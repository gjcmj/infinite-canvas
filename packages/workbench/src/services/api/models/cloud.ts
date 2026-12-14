import { ModelExecutionError, modelErrorMessages, type ModelMediaInput } from "@infinite-canvas/shared/model-http";
import type { AiTextMessage, ModelTextEvent } from "@infinite-canvas/shared/model-execution";
import { blobToDataUrl } from "@workbench/services/image-storage";
import { cloudGeneralBasePath, cloudLoginUrl } from "../../cloud/api";
import { getCloudSession } from "../../cloud/session";
import type { ModelAdapter, ModelRequestOptions, VideoGenerationTaskState, VideoTaskSubmission } from "./types";

type GatewayErrorBody = { error?: { message?: unknown; code?: unknown } };
type CloudResponse = {
    status?: string;
    output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
    error?: { message?: string };
};
type CloudImageResponse = { data?: Array<{ url?: string }> };
type CloudVideo = {
    id?: string;
    status?: string;
    content?: { video_url?: string };
    error?: { message?: string };
};

function requireSession() {
    const session = getCloudSession();
    if (!session) throw new ModelExecutionError("MODEL_AUTH", "云端会话尚未就绪，请刷新后重试");
    return session;
}

function gatewayError(status: number, body: GatewayErrorBody | null) {
    const message = typeof body?.error?.message === "string" ? body.error.message.trim() : "";
    if (status === 401) return new ModelExecutionError("MODEL_AUTH", message || "登录已失效，请重新登录");
    if (status === 403) return new ModelExecutionError("MODEL_AUTH", message || "当前账号没有该团队或项目的写权限");
    if (status === 404) return new ModelExecutionError("MODEL_NOT_FOUND", message);
    if (status === 429) return new ModelExecutionError("MODEL_LIMITED", message && /余额|quota|balance/i.test(message) ? message : `余额不足${message ? `：${message}` : ""}`);
    if (status === 503) return new ModelExecutionError("MODEL_BUSY", message);
    return new ModelExecutionError("MODEL_FAILED", message);
}

async function gatewayJson<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
    let response: Response;
    try {
        response = await fetch(`${cloudGeneralBasePath}${path}`, {
            method: init.method ?? "GET",
            headers: init.body === undefined ? undefined : { "content-type": "application/json" },
            body: init.body === undefined ? undefined : JSON.stringify(init.body),
            credentials: "include",
            cache: "no-store",
            signal: init.signal,
        });
    } catch (error) {
        init.signal?.throwIfAborted();
        if (error instanceof ModelExecutionError) throw error;
        throw new ModelExecutionError("MODEL_NETWORK");
    }
    const body = (await response.json().catch(() => null)) as GatewayErrorBody | T | null;
    if (response.status === 401) {
        location.assign(cloudLoginUrl);
        throw gatewayError(401, body as GatewayErrorBody | null);
    }
    if (!response.ok) throw gatewayError(response.status, body as GatewayErrorBody | null);
    return body as T;
}

function textContent(content: AiTextMessage["content"]) {
    if (typeof content === "string") return content;
    return content.flatMap((part) => part.type === "text" ? [part.text] : []).join("");
}

function gatewayResolution(value: string) {
    const number = value.replace(/p$/i, "");
    if (number === "2160") return "4k";
    return number ? `${number}p` : "720p";
}

function mediaUrl(media: ModelMediaInput) {
    const value = media.storageKey || media.url;
    if (!value) throw new ModelExecutionError("MODEL_REFERENCE_MISSING");
    return value;
}

async function readGatewayImage(url: string, signal?: AbortSignal) {
    if (url.startsWith("data:")) return url;
    try {
        const response = await fetch(url, { signal });
        signal?.throwIfAborted();
        if (!response.ok) throw new ModelExecutionError("MODEL_RESULT_MISSING");
        return blobToDataUrl(await response.blob());
    } catch (error) {
        signal?.throwIfAborted();
        throw error instanceof ModelExecutionError ? error : new ModelExecutionError("MODEL_RESULT_MISSING");
    }
}

/**
 * 云端模型执行：所有请求都发往后端系统网关，身份与额度由同源 Cookie 与团队归属决定。
 */
export function createCloudModels(): ModelAdapter {
    return {
        async fetchText() {
            throw new Error("云端模式不提供 Agent 文本请求");
        },
        async generateText({ call, messages }, { signal, onEvent }) {
            const session = requireSession();
            const system = messages.filter((message) => message.role === "system").map((message) => textContent(message.content)).join("\n\n");
            const user = messages.filter((message) => message.role === "user").map((message) => textContent(message.content)).join("\n\n");
            const body: Record<string, unknown> = { model: call.model, input: user, group_id: session.groupId, project_id: session.projectId, stream: false };
            if (system) body.instructions = system;
            if (call.reasoningEffort !== "auto") body.reasoning = { effort: call.reasoningEffort };
            const response = await gatewayJson<CloudResponse>("/responses", { method: "POST", body, signal });
            if (response.status === "failed") throw new ModelExecutionError("MODEL_FAILED", response.error?.message);
            const text = (response.output ?? []).flatMap((item) => item.type === "message" ? item.content ?? [] : []).filter((part) => part.type === "output_text").map((part) => part.text ?? "").join("");
            if (!text) throw new ModelExecutionError("MODEL_RESULT_MISSING");
            const event: ModelTextEvent = { type: "text", text };
            onEvent(event);
            return text;
        },
        async generateImages({ call, prompt, images, options }, requestOptions?: ModelRequestOptions) {
            const signal = requestOptions?.signal;
            const session = requireSession();
            const body: Record<string, unknown> = { model: call.model, prompt, output_format: "png", group_id: session.groupId, project_id: session.projectId };
            if (options.size) body.size = options.size;
            if (images.length) body.image = images.map(mediaUrl);
            if (options.count > 1) {
                body.sequential_image_generation = "auto";
                body.sequential_image_generation_options = { max_images: Math.min(15, Math.max(1, options.count)) };
            }
            const response = await gatewayJson<CloudImageResponse>("/images/generations", { method: "POST", body, signal });
            const urls = (response.data ?? []).flatMap((item) => item.url ? [item.url] : []);
            if (!urls.length) throw new ModelExecutionError("MODEL_RESULT_MISSING");
            return Promise.all(urls.map((url) => readGatewayImage(url, signal)));
        },
        async generateAudio() {
            throw new ModelExecutionError("MODEL_UNAVAILABLE", "云端模式暂不支持音频生成");
        },
        async createVideoTask({ call, prompt, images, videos, audios, options }, requestOptions?: ModelRequestOptions): Promise<VideoTaskSubmission> {
            const signal = requestOptions?.signal;
            const session = requireSession();
            const content: Array<Record<string, unknown>> = [{ type: "text", text: prompt }];
            for (const image of images) content.push({ type: "image_url", image_url: { url: mediaUrl(image) }, role: "reference_image" });
            for (const video of videos ?? []) content.push({ type: "video_url", video_url: { url: mediaUrl(video) }, role: "reference_video" });
            for (const audio of audios ?? []) content.push({ type: "audio_url", audio_url: { url: mediaUrl(audio) }, role: "reference_audio" });
            const body: Record<string, unknown> = {
                model: call.model,
                content,
                duration: Math.min(30, Math.max(4, Math.round(Number(options.seconds) || 4))),
                resolution: gatewayResolution(options.resolution),
                ratio: options.ratio === "auto" ? "adaptive" : options.ratio,
                group_id: session.groupId,
                project_id: session.projectId,
            };
            const response = await gatewayJson<CloudVideo>("/videos", { method: "POST", body, signal });
            if (!response.id) throw new ModelExecutionError("MODEL_RESULT_MISSING", "视频接口没有返回任务标识");
            return { id: response.id };
        },
        async queryVideoTask({ taskId }, requestOptions?: ModelRequestOptions): Promise<VideoGenerationTaskState> {
            const signal = requestOptions?.signal;
            const video = await gatewayJson<CloudVideo>(`/videos/${encodeURIComponent(taskId)}`, { signal });
            if (video.status === "succeeded") {
                const url = video.content?.video_url;
                if (!url) throw new ModelExecutionError("MODEL_RESULT_MISSING");
                return { status: "completed", result: { url } };
            }
            if (video.status === "failed") return { status: "failed", error: video.error?.message || modelErrorMessages.MODEL_TASK_FAILED };
            return { status: "pending" };
        },
    };
}
