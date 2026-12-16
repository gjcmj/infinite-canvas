import type { CloudEntrySession } from "./session";

export type CloudEntryProblem = "MISSING_CONTEXT" | "INVALID_CANVAS_ID" | "PROJECT_NOT_CANVAS" | "CANVAS_NOT_FOUND" | "CANVAS_UNREADABLE";

export class CloudEntryError extends Error {
    constructor(readonly problem: CloudEntryProblem) {
        super(problem);
        this.name = "CloudEntryError";
    }
}

/** 前置页面写入的团队与项目键。 */
export const cloudContextKeys = { groupId: "group_id", projectId: "project_id" } as const;
const maxCanvasIdLength = 64;

function positiveInteger(value: string | null) {
    if (!value) return null;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function readCloudSession(search: string, store: Storage = localStorage): CloudEntrySession {
    const groupId = positiveInteger(store.getItem(cloudContextKeys.groupId));
    const projectId = positiveInteger(store.getItem(cloudContextKeys.projectId));
    if (groupId === null || projectId === null) throw new CloudEntryError("MISSING_CONTEXT");
    const canvasId = new URLSearchParams(search).get("canvasId")?.trim() || null;
    if (canvasId && canvasId.length > maxCanvasIdLength) throw new CloudEntryError("INVALID_CANVAS_ID");
    return { groupId, projectId, canvasId };
}
