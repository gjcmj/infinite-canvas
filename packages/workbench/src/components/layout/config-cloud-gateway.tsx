import { CircleAlert, Coins, LoaderCircle, RefreshCw, Server } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@infinite-canvas/plugin-sdk/ui/button";
import type { ModelCapability } from "@infinite-canvas/shared/models";
import { modelCapabilityLabels } from "@workbench/constant/labels";
import { useCloudGatewayStore } from "@workbench/stores/use-cloud-gateway-store";

const capabilityOrder: ModelCapability[] = ["text", "image", "video"];

function formatBalance(value: number) {
    return value.toLocaleString("zh-CN", { maximumFractionDigits: 4 });
}

/** 云端渠道页：系统网关只读，模型由平台清单驱动，展示团队余额。 */
export function ConfigCloudGateway({ signal }: { signal: AbortSignal }) {
    const status = useCloudGatewayStore((state) => state.status);
    const error = useCloudGatewayStore((state) => state.error);
    const models = useCloudGatewayStore((state) => state.models);
    const groupName = useCloudGatewayStore((state) => state.groupName);
    const balance = useCloudGatewayStore((state) => state.balance);
    const balanceStatus = useCloudGatewayStore((state) => state.balanceStatus);
    const load = useCloudGatewayStore((state) => state.load);
    const refreshBalance = useCloudGatewayStore((state) => state.refreshBalance);

    useEffect(() => {
        if (!signal.aborted) void refreshBalance();
    }, [refreshBalance, signal]);

    return <div data-cloud-gateway="1" role="region" aria-label="系统网关" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 lg:px-8">
        <div className="flex min-w-0 items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--channel-line)">
                <Server aria-hidden className="size-5 text-(--channel-secondary)" />
            </div>
            <div className="min-w-0">
                <h2 className="m-0 text-base font-semibold">系统网关</h2>
                <p className="m-0 mt-1 text-xs leading-5 text-(--channel-secondary)">平台统一提供的模型渠道。云端不保存个人密钥，模型清单与余额由后端返回。</p>
            </div>
        </div>

        {status === "error" ? <div role="alert" data-cloud-gateway-error className="mt-5 flex items-start gap-3 rounded-xl border border-(--channel-line) px-4 py-3">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 flex-1">
                <p className="m-0 text-sm font-medium">模型清单加载失败</p>
                <p className="m-0 mt-1 text-xs leading-5 text-(--channel-secondary) [overflow-wrap:anywhere]">{error || "请稍后重试"}</p>
            </div>
            <Button type="button" variant="ghost" size="xs" className="shrink-0" onClick={() => { if (!signal.aborted) void load(); }}>
                <RefreshCw aria-hidden className="size-3.5" />重新加载模型
            </Button>
        </div> : null}

        <div className="mt-5 grid gap-3 rounded-xl border border-(--channel-line) p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0">
                <p className="m-0 text-xs text-(--channel-secondary)">团队</p>
                <p className="m-0 mt-1 truncate text-sm font-medium">{groupName || "当前团队"}</p>
            </div>
            <div className="min-w-0 sm:text-right" data-cloud-balance>
                <p className="m-0 flex items-center gap-1.5 text-xs text-(--channel-secondary) sm:justify-end"><Coins aria-hidden className="size-3.5" />团队余额（站内代币）</p>
                <p className="m-0 mt-1 text-lg font-semibold tabular-nums">{balanceStatus === "ready" && balance !== null ? formatBalance(balance) : balanceStatus === "error" ? "余额不可用" : "读取中…"}</p>
            </div>
        </div>

        {status === "loading" && !models.length ? <div className="mt-5 flex items-center gap-2 text-sm text-(--channel-secondary)"><LoaderCircle aria-hidden className="size-4 animate-spin" />正在加载模型清单…</div> : null}

        {status === "ready" ? <div className="mt-5 grid gap-4">
            {capabilityOrder.map((capability) => {
                const items = models.filter((model) => model.capability === capability);
                return <section key={capability} className="rounded-xl border border-(--channel-line) p-4">
                    <div className="flex items-center justify-between gap-3">
                        <h3 className="m-0 text-sm font-semibold">{modelCapabilityLabels[capability]}</h3>
                        <span className="shrink-0 text-xs text-(--channel-secondary)">{items.length ? `${items.length} 个模型` : "暂无模型"}</span>
                    </div>
                    {items.length ? <div className="mt-3 flex flex-wrap gap-2">
                        {items.map((model) => <span key={model.name} data-cloud-model={model.name} className="min-w-0 max-w-full truncate rounded-lg border border-(--channel-line) px-2.5 py-1 text-xs" title={model.name}>{model.name}</span>)}
                    </div> : <p className="m-0 mt-3 text-xs text-(--channel-secondary)">平台暂未提供该用途的模型。</p>}
                </section>;
            })}
        </div> : null}
    </div>;
}
