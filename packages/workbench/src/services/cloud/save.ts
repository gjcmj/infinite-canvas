import type { CanvasDocument } from "@infinite-canvas/shared/canvas/schema/canvas";
import { StorageError } from "@infinite-canvas/shared/storage-data";
import { CloudApiError, cloudJson } from "./api";

/** 后端限制的画布名称长度，保存前按此兜底截断。 */
export const cloudCanvasTitleLimit = 255;

type CloudCanvasRecord = {
    canvasId?: string;
    jsonFileId?: number;
    jsonUrl?: string;
    isOwner?: boolean;
    updatedAt?: string;
};

export type SavedCloudCanvas = { canvasId: string; jsonFileId?: number; isOwner?: boolean };

/**
 * 保存画布：同一项目 + 同一画布标识更新同一条记录，首次保存由后端创建。
 * 每次保存都会上传一个新的 JSON 文件，调用方需要控制频率。
 */
export async function saveCloudCanvas(projectId: number, canvasId: string, document: CanvasDocument): Promise<SavedCloudCanvas> {
    const form = new FormData();
    form.append("project_id", String(projectId));
    form.append("canvas_id", canvasId);
    form.append("title", (document.title ?? "").slice(0, cloudCanvasTitleLimit));
    form.append("file", new Blob([JSON.stringify(document)], { type: "application/json" }), "canvas.json");
    try {
        const saved = await cloudJson<CloudCanvasRecord>("/canvases", { method: "POST", body: form });
        return { canvasId: saved?.canvasId ?? canvasId, jsonFileId: saved?.jsonFileId, isOwner: saved?.isOwner };
    } catch (error) {
        throw saveFailure(error);
    }
}

/** 删除画布（软删除，JSON 文件不动）；云端界面不提供入口，仅保证适配器语义与测试清理可用。 */
export async function deleteCloudCanvas(projectId: number, canvasId: string): Promise<void> {
    try {
        await cloudJson<null>(`/canvases/${encodeURIComponent(canvasId)}?project_id=${projectId}`, { method: "DELETE" });
    } catch (error) {
        throw saveFailure(error);
    }
}

function saveFailure(error: unknown) {
    if (error instanceof CloudApiError) {
        if (error.code === 40101) return new StorageError("CLOUD_UNAUTHORIZED");
        if (error.code === 40102) return new StorageError("CLOUD_FORBIDDEN");
        if (error.code === 40046) return new StorageError("CLOUD_NOT_OWNER");
        // 40006 是后端参数校验（字段超长、非法枚举等），不是网络问题，提示必须区分开。
        if (error.code === 40006 || error.code === 40049) return new StorageError("CLOUD_REJECTED");
    }
    return new StorageError("CLOUD_UNAVAILABLE");
}
