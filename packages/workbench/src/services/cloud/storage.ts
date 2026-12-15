import type { StorageAdapter } from "@infinite-canvas/shared/storage";
import { StorageError } from "@infinite-canvas/shared/storage-data";
import { canvasDocumentSchema, type CanvasDocument } from "@infinite-canvas/shared/canvas/schema/canvas";
import { assetLibraryKey } from "@infinite-canvas/shared/sync-records";
import { createBrowserStorage } from "../storage/browser";
import { cloudVideoConnectionFingerprint } from "../channels/cloud";
import { createCloudMediaCache } from "./media";
import { deleteCloudCanvas, saveCloudCanvas } from "./save";
import { adoptCloudCanvasId } from "./session";

type CloudStorageOptions = {
    projectId: number;
    canvasId: string;
    document: CanvasDocument;
    /** 新画布首次保存成功后把生成的标识补进地址栏。 */
    adoptCanvasId: boolean;
    isOwner: boolean;
};

/**
 * 云端模式沿用浏览器实现承载本地缓存与偏好，画布文档替换为云端读取与保存结果。
 * 每次保存都是一次独立上传，调用频率由画布状态层的云端保存策略控制。
 */
export function createCloudStorage({ projectId, canvasId, document, adoptCanvasId, isOwner }: CloudStorageOptions): StorageAdapter {
    // 云端资产库是本机元数据，按项目分区保存；本地模式继续使用全局键。
    const base = createBrowserStorage({ assetLibraryKey: `${assetLibraryKey}:project:${projectId}` });
    let current = document;
    let currentCanvasId = canvasId;
    let adopted = false;
    const projects: StorageAdapter["projects"] = {
        async getItem<T>(key: string) {
            return (key === current.id ? structuredClone(current) : null) as T | null;
        },
        async setItem<T>(key: string, value: T): Promise<T> {
            const parsed = canvasDocumentSchema.safeParse(value);
            if (!parsed.success || parsed.data.id !== key || key !== current.id) throw new StorageError("STORAGE_INVALID");
            if (!isOwner) throw new StorageError("CLOUD_NOT_OWNER");
            const saved = await saveCloudCanvas(projectId, currentCanvasId, parsed.data);
            current = parsed.data;
            currentCanvasId = saved.canvasId;
            if (adoptCanvasId && !adopted) {
                adopted = true;
                adoptCloudCanvasId(saved.canvasId);
            }
            return value;
        },
        async removeItem() {
            await deleteCloudCanvas(projectId, currentCanvasId);
        },
        async clear() {
            // 云端画布不在本地留存，清空本地缓存不需要动作。
        },
        async iterate<T, R>(iterator: (value: T, key: string, index: number) => R) {
            return iterator(current as unknown as T, current.id, 0);
        },
        async tombstones() {
            return [];
        },
        async deleteProject(key: string, deletion) {
            await deleteCloudCanvas(projectId, currentCanvasId);
            return { key, deletedAt: "deletedAt" in deletion && deletion.deletedAt ? deletion.deletedAt : new Date().toISOString(), value: null };
        },
    };
    // 图片与媒体集合在云端以本机缓存优先；缓存未命中时按对象键换链下载后写回。
    // 视频任务连接指纹在云端只由固定网关与任务标识计算，无需保存任务回执即可在刷新后复算。
    return {
        ...base,
        kind: "cloud",
        projects,
        images: createCloudMediaCache(base.images),
        media: createCloudMediaCache(base.media),
        async canvasVideoConnection(task) {
            return cloudVideoConnectionFingerprint(task.runId);
        },
    };
}
