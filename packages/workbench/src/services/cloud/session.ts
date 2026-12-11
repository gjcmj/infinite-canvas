/** 启动时解析出的云端会话上下文，供路由与页面读取。 */
export type CloudSession = { groupId: number; projectId: number; canvasId: string | null };

let current: CloudSession | null = null;

export function setCloudSession(session: CloudSession) {
    current = session;
}

export function getCloudSession(): CloudSession | null {
    return current;
}
