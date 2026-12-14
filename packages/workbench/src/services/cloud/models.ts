import { modelCapabilities, type ModelCapability } from "@infinite-canvas/shared/models";
import { cloudGeneralJson, cloudJson } from "./api";

/** 网关返回的模型条目；id 是平台标识，name 才是请求里使用的模型名。 */
export type CloudGatewayModel = { id: string; name: string; capability: ModelCapability };

export type CloudTeamHealth = { groupId: number; groupName: string; balance: number };

const cloudModelCapabilities: ModelCapability[] = ["text", "image", "video"];

type CloudModelList = { models?: unknown };

function isCapability(value: unknown): value is ModelCapability {
    return typeof value === "string" && (modelCapabilities as readonly string[]).includes(value);
}

/** 读取平台模型清单；音频不在云端可用范围，同名模型只保留第一条。 */
export async function fetchCloudGatewayModels(): Promise<CloudGatewayModel[]> {
    const payload = await cloudGeneralJson<CloudModelList>("/api/models");
    const raw = Array.isArray(payload?.models) ? payload.models : [];
    const models: CloudGatewayModel[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const { id, name, capability } = item as Record<string, unknown>;
        if (typeof name !== "string" || !name || !isCapability(capability)) continue;
        if (!cloudModelCapabilities.includes(capability)) continue;
        if (seen.has(name)) {
            console.warn("[cloud] 网关模型名称重复，已保留首条", { id, name, capability });
            continue;
        }
        seen.add(name);
        models.push({ id: typeof id === "string" ? id : name, name, capability });
    }
    return models;
}

export async function fetchCloudTeamHealth(groupId: number): Promise<CloudTeamHealth> {
    const data = await cloudJson<Partial<CloudTeamHealth>>(`/canvas/health?group_id=${groupId}`);
    return { groupId: groupId, groupName: typeof data?.groupName === "string" ? data.groupName : "", balance: typeof data?.balance === "number" && Number.isFinite(data.balance) ? data.balance : 0 };
}
