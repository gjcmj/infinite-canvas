import type { StorageAdapter } from "@infinite-canvas/shared/storage";
import { StorageError } from "@infinite-canvas/shared/storage-data";
import type { CanvasDocument } from "@infinite-canvas/shared/canvas/schema/canvas";
import { createBrowserStorage } from "../storage/browser";

/**
 * 云端模式沿用浏览器实现承载本地缓存与偏好，只有画布文档替换为云端读取结果。
 * 保存尚未接入，写入一律报错而不是静默成功，避免用户以为改动已经上云。
 */
export function createCloudStorage(document: CanvasDocument | null): StorageAdapter {
    const base = createBrowserStorage();
    const projects: StorageAdapter["projects"] = {
        async getItem<T>(key: string) {
            return (document && key === document.id ? structuredClone(document) : null) as T | null;
        },
        async setItem<T>(): Promise<T> {
            throw new StorageError("STORAGE_UNAVAILABLE");
        },
        async removeItem() {
            throw new StorageError("STORAGE_UNAVAILABLE");
        },
        async clear() {
            // 云端画布不在本地留存，清空本地缓存不需要动作。
        },
        async iterate<T, R>(iterator: (value: T, key: string, index: number) => R) {
            if (!document) return undefined;
            return iterator(document as unknown as T, document.id, 0);
        },
        async tombstones() {
            return [];
        },
    };
    return { ...base, kind: "cloud", projects };
}
