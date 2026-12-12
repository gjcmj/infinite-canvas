import { storage } from "@workbench/services/storage/runtime";
import { isCloudObjectKey } from "@workbench/services/cloud/media";
import { readImageBlob, uploadCanvasImage, type UploadedImage } from "@workbench/services/image-storage";
import { readMediaBlob, uploadCanvasMediaFile, type UploadedFile } from "@workbench/services/file-storage";

/** 上传图片得到可写入节点的图片信息；云端模式只返回后端对象键，本地内容保存为新键。 */
export async function prepareImage(input: string | Blob, signal: AbortSignal): Promise<Omit<UploadedImage, "url"> & { url?: string }> {
    const { url, ...image } = await uploadCanvasImage(input, { signal });
    if (!url || url.startsWith("blob:")) {
        if (url) URL.revokeObjectURL(url);
        return image;
    }
    return { ...image, url };
}

/**
 * 把素材库等来源的媒体引用转成可写入画布的云端对象键：
 * 已含对象键直接复用；本机键或外链先读取 Blob 再上传。本地模式保持原引用。
 */
export async function ensureCanvasMediaKey(source: { kind: "image" | "video" | "audio"; storageKey?: string; url?: string }, signal: AbortSignal): Promise<string | undefined> {
    if (storage.kind !== "cloud") return source.storageKey;
    if (source.storageKey && isCloudObjectKey(source.storageKey)) return source.storageKey;
    if (!source.storageKey && !source.url) return undefined;
    signal.throwIfAborted();
    if (source.kind === "image") {
        const blob = await readImageBlob(source.storageKey, source.url, { signal });
        signal.throwIfAborted();
        return (await uploadCanvasImage(blob, { signal })).storageKey;
    }
    const blob = await readMediaBlob(source.storageKey, source.url, { signal });
    signal.throwIfAborted();
    return (await uploadCanvasMediaFile(blob, source.kind, signal)).storageKey;
}

/** 云端模式把无法直接落库的外链结果重新下载后上传；本地模式保持原对象。 */
export async function uploadExternalCanvasMedia(file: UploadedFile, signal: AbortSignal): Promise<UploadedFile> {
    if (storage.kind !== "cloud" || !file.url) return file;
    return uploadCanvasMediaFile(file.url, "file", signal);
}
