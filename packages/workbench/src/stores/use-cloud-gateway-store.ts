import { create } from "zustand";

import { createCloudChannel } from "@workbench/services/channels/cloud";
import { fetchCloudGatewayModels, fetchCloudTeamHealth, type CloudGatewayModel } from "@workbench/services/cloud/models";
import { getCloudSession } from "@workbench/services/cloud/session";
import { applyCloudChannels } from "./use-config-store";

export type CloudGatewayStatus = "loading" | "ready" | "error";
export type CloudBalanceStatus = "idle" | "loading" | "ready" | "error";

type CloudGatewayStore = {
    status: CloudGatewayStatus;
    error: string | null;
    models: CloudGatewayModel[];
    groupName: string;
    balance: number | null;
    balanceStatus: CloudBalanceStatus;
    load: () => Promise<void>;
    refreshBalance: () => Promise<void>;
};

function readError(error: unknown, fallback: string) {
    return error instanceof Error && error.message ? error.message : fallback;
}

/** 云端模型清单与团队余额；清单失败时清空模型，不回退本地渠道。 */
export const useCloudGatewayStore = create<CloudGatewayStore>((set, get) => ({
    status: "loading",
    error: null,
    models: [],
    groupName: "",
    balance: null,
    balanceStatus: "idle",
    async load() {
        set({ status: "loading", error: null });
        applyCloudChannels(null);
        try {
            const models = await fetchCloudGatewayModels();
            if (!models.length) throw new Error("平台暂未提供可用模型");
            applyCloudChannels(createCloudChannel(models));
            set({ status: "ready", models });
        } catch (error) {
            applyCloudChannels(null);
            set({ status: "error", error: readError(error, "模型清单加载失败"), models: [] });
        }
        await get().refreshBalance();
    },
    async refreshBalance() {
        const session = getCloudSession();
        if (!session) return;
        set({ balanceStatus: "loading" });
        try {
            const health = await fetchCloudTeamHealth(session.groupId);
            set({ groupName: health.groupName, balance: health.balance, balanceStatus: "ready" });
        } catch {
            set({ groupName: "", balance: null, balanceStatus: "error" });
        }
    },
}));
