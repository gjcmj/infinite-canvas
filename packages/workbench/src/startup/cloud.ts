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
 * 模型与插件在本阶段仍沿用本地实现，接口契约替换由后续 change 承接。
 */
export async function startCloud() {
    await prepareBrowserStorage();
    const session = readCloudSession(location.search);
    await assertCanvasProject(session);
    const { canvasId, document, isOwner } = await loadCloudCanvas(session);
    setCloudSession({ ...session, canvasId, isOwner });
    initializeStorage(createCloudStorage({ projectId: session.projectId, canvasId, document, adoptCanvasId: session.canvasId === null, isOwner }));
    initializeStorageInspection(createBrowserStorageInspection());
    initializeWorkspaceConfig(createBrowserWorkspaceConfig());
    await loadWorkspaceConfig();
    const { createBrowserNetwork } = await import("../services/network/browser");
    initializeNetwork(createBrowserNetwork());
    // 模型脚本库在导入时读取存储，必须等存储初始化后再加载。
    const { createBrowserModels } = await import("../services/api/models/browser");
    const { createBrowserChannels } = await import("../services/channels/browser");
    initializeChannels(createBrowserChannels());
    const { loadChannelConfig } = await import("../stores/use-config-store");
    await loadChannelConfig();
    initializeModels(createBrowserModels());
    const { createBrowserPlugins } = await import("../services/plugins/browser");
    initializePlugins(createBrowserPlugins());
}
