/**
 * 云端接口客户端：页面与接口同源，登录态由浏览器自动携带的 Cookie 提供，
 * 客户端不读取、不保存、不追加任何凭据。
 */
export const cloudBasePath = "/drama_forge/v1";
export const cloudGeneralBasePath = "/general/v1";
export const cloudLoginUrl = "https://ucgc.le.com";

export class CloudApiError extends Error {
    constructor(readonly code: number, message: string) {
        super(message);
        this.name = "CloudApiError";
    }
}

export class CloudUnauthorizedError extends CloudApiError {
    constructor(message = "账号未登录") {
        super(40101, message);
        this.name = "CloudUnauthorizedError";
    }
}

type CloudEnvelope<T> = { code?: number; message?: string; data?: T };

function redirectToLogin() {
    location.assign(cloudLoginUrl);
}

async function cloudRequest<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await fetch(url, { cache: "no-store", credentials: "include", ...init });
    // 鉴权失败是后端唯一使用真实 HTTP 状态码的场景，其余业务错误都在 body 里。
    if (response.status === 401) {
        redirectToLogin();
        throw new CloudUnauthorizedError();
    }
    const payload = (await response.json().catch(() => null)) as CloudEnvelope<T> | null;
    if (payload?.code === 40101) {
        redirectToLogin();
        throw new CloudUnauthorizedError(payload.message);
    }
    if (!payload || payload.code !== 0) throw new CloudApiError(typeof payload?.code === "number" ? payload.code : -1, payload?.message ?? "云端请求失败");
    return payload.data as T;
}

export function cloudJson<T>(path: string, init?: RequestInit): Promise<T> {
    return cloudRequest(`${cloudBasePath}${path}`, init);
}

/** 模型网关挂在 /general/v1，与画布接口同源但路径前缀不同。 */
export function cloudGeneralJson<T>(path: string, init?: RequestInit): Promise<T> {
    return cloudRequest(`${cloudGeneralBasePath}${path}`, init);
}
