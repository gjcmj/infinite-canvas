import { initializePlugins } from "../services/plugins/runtime";
import { prepareBrowserStorage } from "../services/storage/browser-stores";
import { initializeStorage } from "../services/storage/runtime";
import { initializeChannels } from "../services/channels/runtime";
import { initializeModels } from "../services/api/models/runtime";
import { initializeNetwork } from "../services/network/runtime";
import { initializeWorkspaceConfig } from "../services/workspace-config/runtime";
import { createBrowserWorkspaceConfig } from "../services/workspace-config/browser";
import { loadWorkspaceConfig } from "../stores/use-workspace-config-store";
import { initializeStorageInspection } from "../services/storage-inspection/runtime";
import { createBrowserStorageInspection } from "../services/storage-inspection/browser";
import { assertCanvasProject, loadCloudCanvas } from "../services/cloud/canvas";
import { readCloudSession } from "../services/cloud/context";
import { setCloudSession } from "../services/cloud/session";
import { createCloudStorage } from "../services/cloud/storage";

/**
 * 云端模式启动：先解析团队/项目/画布上下文并读取画布，再注入其余能力。
 * 模型经后端系统网关执行，渠道与清单只存在内存，不回退本地配置。
 */
export async function startCloud() {
    await prepareBrowserStorage();
    const session = readCloudSession(location.search);
    await assertCanvasProject(session);
    const { canvasId, document, isOwner } = await loadCloudCanvas(session);
    setCloudSession({ ...session, canvasId, isOwner, persisted: session.canvasId !== null });
    initializeStorage(createCloudStorage({ projectId: session.projectId, canvasId, document, adoptCanvasId: session.canvasId === null, isOwner }));
    initializeStorageInspection(createBrowserStorageInspection());
    initializeWorkspaceConfig(createBrowserWorkspaceConfig());
    await loadWorkspaceConfig();
    const { createBrowserNetwork } = await import("../services/network/browser");
    initializeNetwork(createBrowserNetwork());
    // 网关清单与渠道必须在模型适配器之前就绪，画布面板才能拿到可选模型。
    const { createCloudChannels } = await import("../services/channels/cloud");
    initializeChannels(createCloudChannels());
    const { useCloudGatewayStore } = await import("../stores/use-cloud-gateway-store");
    await useCloudGatewayStore.getState().load();
    const { createCloudModels } = await import("../services/api/models/cloud");
    initializeModels(createCloudModels());
    const { createBrowserPlugins } = await import("../services/plugins/browser");
    initializePlugins(createBrowserPlugins());
}
