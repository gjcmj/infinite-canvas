import { nanoid } from "nanoid";
import { canvasDocumentSchema, type CanvasDocument } from "@infinite-canvas/shared/canvas/schema/canvas";
import { cloudJson } from "./api";
import { CloudEntryError } from "./context";
import type { CloudEntrySession } from "./session";

type CloudProject = { id?: number; projectKind?: number };
type CloudCanvasItem = { canvasId?: string; title?: string; jsonUrl?: string; isOwner?: boolean };
type CloudCanvasList = { total?: number; page?: number; pageSize?: number; list?: CloudCanvasItem[] };

const pageSize = 200;
const maxPages = 50;

/** 画布接口只对画布项目开放，提前校验可以避免进入后收到 40049。 */
export async function assertCanvasProject(session: CloudEntrySession) {
    const project = await cloudJson<CloudProject>(`/projects/${session.projectId}`);
    if (project?.projectKind !== 2) throw new CloudEntryError("PROJECT_NOT_CANVAS");
}

async function findCanvas(session: CloudEntrySession & { canvasId: string }) {
    for (let page = 1; page <= maxPages; page += 1) {
        const result = await cloudJson<CloudCanvasList>(`/canvases?project_id=${session.projectId}&page=${page}&pageSize=${pageSize}`);
        const hit = result?.list?.find((item) => item.canvasId === session.canvasId);
        if (hit) return hit;
        const total = result?.total ?? 0;
        if ((page * pageSize) >= total) break;
    }
    return null;
}

/**
 * 读取云端画布。文档 id 统一改写为项目 id，让本地状态层继续按项目维度工作；
 * 后端记录仍以 canvasId 为准。
 */
function blankDocument(projectId: number): CanvasDocument {
    const now = new Date().toISOString();
    return { schemaVersion: 1, id: String(projectId), title: "无限画布", nodes: [], connections: [], createdAt: now, updatedAt: now };
}

export async function loadCloudCanvas(session: CloudEntrySession): Promise<{ canvasId: string; document: CanvasDocument; isOwner: boolean }> {
    if (!session.canvasId) return { canvasId: nanoid(), document: blankDocument(session.projectId), isOwner: true };
    const item = await findCanvas({ ...session, canvasId: session.canvasId });
    if (!item) throw new CloudEntryError("CANVAS_NOT_FOUND");
    if (!item.jsonUrl) throw new CloudEntryError("CANVAS_UNREADABLE");
    const response = await fetch(item.jsonUrl, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) throw new CloudEntryError("CANVAS_UNREADABLE");
    const raw = await response.json().catch(() => null);
    const parsed = canvasDocumentSchema.safeParse(raw);
    if (!parsed.success) throw new CloudEntryError("CANVAS_UNREADABLE");
    return { canvasId: session.canvasId, document: { ...parsed.data, id: String(session.projectId) }, isOwner: item.isOwner === true };
}
