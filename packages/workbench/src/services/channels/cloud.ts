import type { ChannelAdapter } from "./runtime";
import type { ModelChannel } from "@infinite-canvas/shared/channels";
import { sha256 } from "@infinite-canvas/shared/utils/sha256";
import { fetchCloudGatewayModels, type CloudGatewayModel } from "../cloud/models";

/** 固定标识参与视频任务指纹，刷新页面后必须保持一致。 */
export const cloudGatewayChannelId = "cloud-gateway";
export const cloudGatewayGroupId = "cloud-team";
export const cloudGatewayBaseUrl = "/general/v1";
export const cloudGatewayName = "系统网关";

/**
 * 云端只有唯一网关，视频任务连接指纹由固定渠道信息与任务随机标识计算，
 * 与 `modelConnectionFingerprint` 的字段顺序保持一致，刷新后仍能复算。
 */
export async function cloudVideoConnectionFingerprint(runId: string) {
    return sha256(new TextEncoder().encode(JSON.stringify([runId, cloudGatewayChannelId, cloudGatewayBaseUrl, cloudGatewayGroupId, ""])).buffer);
}

export function createCloudChannel(models: CloudGatewayModel[]): ModelChannel {
    return {
        id: cloudGatewayChannelId,
        name: cloudGatewayName,
        baseUrl: cloudGatewayBaseUrl,
        groups: [{ id: cloudGatewayGroupId, name: "平台模型", apiKey: "", models: models.map(({ name, capability }) => ({ name, capability })) }],
    };
}

/** 云端没有渠道管理：加载时返回唯一系统网关，写入直接拒绝。 */
export function createCloudChannels(): ChannelAdapter {
    let models: CloudGatewayModel[] = [];
    return {
        async load() {
            models = await fetchCloudGatewayModels();
            return [createCloudChannel(models)];
        },
        async save() {
            throw new Error("CLOUD_CHANNELS_READ_ONLY");
        },
        async listModels() {
            return models.map((model) => model.name);
        },
    };
}
