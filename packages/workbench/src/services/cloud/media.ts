import type { StorageCollection } from "@infinite-canvas/shared/storage";
import { PluginError } from "@infinite-canvas/shared/plugins";
import { CloudApiError, cloudJson } from "./api";
import { getCloudSession } from "./session";

/**
 * 云端媒体：上传到后端长期存储、按对象键批量换取访问地址、下载后写入本机缓存。
 * 地址只保存在内存，过期后重新申请；画布与本地持久化存储都不保存地址。
 */

const objectKeyPattern = /^LLM\/generate(_store)?\//;
const urlBatchLimit = 100;
const uploadConcurrency = 3;
const downloadConcurrency = 4;
const urlRefreshMarginMs = 30_000;

type CloudFile = { id?: number; storagePath?: string };
type CloudUrls = { results?: { storagePath?: string; url?: string; error?: string }[]; expiresInSeconds?: number };

export function isCloudObjectKey(key: string | undefined): key is string {
    return Boolean(key && objectKeyPattern.test(key));
}

function createLimiter(size: number) {
    let active = 0;
    const queue: (() => void)[] = [];
    return function run<T>(task: () => Promise<T>): Promise<T> {
        return new Promise<T>((resolve, reject) => {
            const start = () => {
                active += 1;
                task().then(resolve, reject).finally(() => {
                    active -= 1;
                    queue.shift()?.();
                });
            };
            if (active < size) start();
            else queue.push(start);
        });
    };
}

const uploadSlot = createLimiter(uploadConcurrency);
const downloadSlot = createLimiter(downloadConcurrency);

type SignedUrl = { url: string; expiresAt: number };
type PendingUrl = { promise: Promise<string>; resolve: (url: string) => void; reject: (error: unknown) => void };
const signedUrls = new Map<string, SignedUrl>();
const pendingUrls = new Map<string, PendingUrl>();
let flushing = false;

function scheduleFlush() {
    if (flushing) return;
    flushing = true;
    window.setTimeout(() => { void flushPendingUrls(); }, 0);
}

async function flushPendingUrls() {
    flushing = false;
    const requests = [...pendingUrls.entries()];
    pendingUrls.clear();
    if (!requests.length) return;
    const session = getCloudSession();
    if (!session) {
        for (const [, pending] of requests) pending.reject(new PluginError("CLOUD_MEDIA_READ_FAILED"));
        return;
    }
    for (let index = 0; index < requests.length; index += urlBatchLimit) {
        await signUrls(requests.slice(index, index + urlBatchLimit), session.projectId);
    }
    // 等待期间新增的缺失键在下个事件循环里再聚一批。
    if (pendingUrls.size) scheduleFlush();
}

async function signUrls(requests: [string, PendingUrl][], projectId: number) {
    try {
        const data = await cloudJson<CloudUrls>("/files/urls", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ storagePaths: requests.map(([key]) => key), project_id: projectId }),
        });
        const expiresAt = Date.now() + (data?.expiresInSeconds ?? 10800) * 1000;
        const resultMap = new Map((data?.results ?? []).map((item) => [item.storagePath, item]));
        for (const [key, pending] of requests) {
            const result = resultMap.get(key);
            if (result?.url) {
                signedUrls.set(key, { url: result.url, expiresAt });
                pending.resolve(result.url);
                continue;
            }
            console.warn("[cloud media] 换取访问地址失败", key, result?.error ?? "未返回地址");
            pending.reject(new PluginError("CLOUD_MEDIA_READ_FAILED"));
        }
    } catch (error) {
        console.warn("[cloud media] 批量换链失败", error);
        const failure = error instanceof CloudApiError && error.code === 40102
            ? new PluginError("CLOUD_MEDIA_FORBIDDEN", { cause: error })
            : new PluginError("CLOUD_MEDIA_READ_FAILED", { cause: error });
        for (const [, pending] of requests) pending.reject(failure);
    }
}

/** 仅本页内存复用有效期内地址；过期或收到 401/403 时重新申请。 */
function cloudMediaUrl(key: string): Promise<string> {
    const cached = signedUrls.get(key);
    if (cached && cached.expiresAt - urlRefreshMarginMs > Date.now()) return Promise.resolve(cached.url);
    signedUrls.delete(key);
    const waiting = pendingUrls.get(key);
    if (waiting) return waiting.promise;
    let resolve!: (url: string) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<string>((settle, fail) => { resolve = settle; reject = fail; });
    pendingUrls.set(key, { promise, resolve, reject });
    scheduleFlush();
    return promise;
}

function downloadMedia(key: string, url: string) {
    return fetch(url, { cache: "no-store", credentials: "omit" }).catch((error) => {
        console.warn("[cloud media] 下载失败", key, error);
        return null;
    });
}

/** 按对象键下载媒体；地址过期或对象被清理时重新申请一次。 */
export function fetchCloudMediaBlob(key: string): Promise<Blob> {
    return downloadSlot(async () => {
        let url = await cloudMediaUrl(key);
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const response = await downloadMedia(key, url);
            if (response?.ok) return response.blob();
            if (attempt === 0 && response && (response.status === 401 || response.status === 403)) {
                signedUrls.delete(key);
                url = await cloudMediaUrl(key);
                continue;
            }
            console.warn("[cloud media] 媒体读取失败", key, response?.status ?? "network");
            throw new PluginError("CLOUD_MEDIA_READ_FAILED");
        }
        throw new PluginError("CLOUD_MEDIA_READ_FAILED");
    });
}

function uploadFailure(error: unknown) {
    if (error instanceof PluginError) return error;
    if (error instanceof CloudApiError) {
        console.warn("[cloud media] 上传失败", error.code, error.message);
        if (error.code === 40102) return new PluginError("CLOUD_MEDIA_FORBIDDEN", { cause: error });
        if (error.code === 40006) return new PluginError("CLOUD_MEDIA_REJECTED", { cause: error });
    } else console.warn("[cloud media] 上传失败", error);
    return new PluginError("CLOUD_MEDIA_UPLOAD_FAILED", { cause: error });
}

/** 单文件上传，`cos_stored=1` 落长期存储并带上当前团队归属。 */
export function uploadCloudMedia(blob: Blob, fileName: string): Promise<{ storageKey: string; fileId?: number }> {
    return uploadSlot(async () => {
        const session = getCloudSession();
        if (!session) throw new PluginError("CLOUD_MEDIA_UPLOAD_FAILED");
        const name = fileName.trim() || "media";
        const form = new FormData();
        form.append("file", new File([blob], name, { type: blob.type || "application/octet-stream" }));
        form.append("cos_stored", "1");
        form.append("group_id", String(session.groupId));
        try {
            const data = await cloudJson<CloudFile>("/files/upload", { method: "POST", body: form });
            if (!data?.storagePath) throw new PluginError("CLOUD_MEDIA_UPLOAD_FAILED");
            return { storageKey: data.storagePath, fileId: data.id };
        } catch (error) {
            throw uploadFailure(error);
        }
    });
}

/**
 * 云端媒体的图片/媒体集合：本机缓存命中直接返回，对象键缺失时换链并下载后写回缓存。
 * 旧的本机键在云端会话中无法解析，直接视为缺失，不发起无效请求。
 */
export function createCloudMediaCache(base: StorageCollection): StorageCollection {
    const collection: StorageCollection = {
        async getItem<T>(key: string) {
            const cached = await base.getItem<T>(key);
            if (cached !== null && cached !== undefined) return cached;
            if (!isCloudObjectKey(key)) return null;
            const blob = await fetchCloudMediaBlob(key);
            await base.setItem(key, blob as T).catch((error) => console.warn("[cloud media] 写入本机缓存失败", key, error));
            return blob as unknown as T;
        },
        setItem: (key, value) => base.setItem(key, value),
        removeItem: (key) => base.removeItem(key),
        clear: () => base.clear(),
        iterate: (iterator) => base.iterate(iterator),
    };
    if (base.tombstones) collection.tombstones = () => base.tombstones!();
    if (base.subscribe) collection.subscribe = (listener) => base.subscribe!(listener);
    return collection;
}
