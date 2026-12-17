import { storage } from "@workbench/services/storage/runtime";

/** 启动时解析出的云端会话上下文，供路由与页面读取。 */
export type CloudSession = { groupId: number; projectId: number; canvasId: string | null; isOwner: boolean; persisted: boolean };

/** 入口阶段只能拿到团队、项目与画布标识；归属（isOwner）在读取画布后才确定。 */
export type CloudEntrySession = Pick<CloudSession, "groupId" | "projectId" | "canvasId">;

let current: CloudSession | null = null;

export function setCloudSession(session: CloudSession) {
    current = session;
}

export function getCloudSession(): CloudSession | null {
    return current;
}

/** 当前页面是否为云端模式；本地浏览器与 CLI/Desktop 都不走云端存储。 */
export function isCloudMode() {
    return storage?.kind === "cloud";
}

/** 非创建者只能查看；本地模式没有云端会话，不进入只读。 */
export function isCloudCanvasReadOnly() {
    return current !== null && !current.isOwner;
}

function replaceCanvasId(target: Window, canvasId: string) {
    const url = new URL(target.location.href);
    if (url.searchParams.get("canvasId") === canvasId) return;
    url.searchParams.set("canvasId", canvasId);
    target.history.replaceState(target.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

/** 首次保存成功后接住生成的画布标识，并补进画布及同源外层页面的地址栏，刷新可直接回到同一画布。 */
export function adoptCloudCanvasId(canvasId: string) {
    if (!current) return;
    replaceCanvasId(window, canvasId);
    try {
        const top = window.top;
        if (top && top !== window && top.location.origin === location.origin) replaceCanvasId(top, canvasId);
    } catch {
        // 跨域嵌入时无法访问外层地址，只更新画布自身地址。
    }
    current = { ...current, canvasId, persisted: true };
}
