import type { Page } from "@playwright/test";

export const probePluginId = "surface-probe";
export const probeNodeType = "surface-probe:panel-node";

const sourceLines = [
    "const R = globalThis.InfiniteCanvasRuntime.React;",
    "const h = R.createElement;",
    "function Content(props) { return h(\"div\", { \"data-probe-content\": \"1\", style: { padding: \"16px\", color: props.ctx.theme.node.text } }, \"插件面板探针\"); }",
    "function Panel(props) {",
    "  const [status, setStatus] = R.useState(\"\");",
    "  const insertAudio = () => {",
    "    props.ctx.transact([{ type: \"add_node\", node: { id: \"probe-audio\", type: \"audio\", title: \"音频探针\", position: { x: 40, y: 40 }, width: 340, height: 120, metadata: { content: \"\", status: \"success\" } } }]).then(() => setStatus(\"已插入\")).catch(() => setStatus(\"音频节点被拒绝\"));",
    "  };",
    "  const insertAssetAudio = () => {",
    "    const pass = { safeParse: (value) => ({ success: true, data: value }) };",
    "    const command = { id: \"builtin:canvas-insert-asset\", scope: \"project\", input: pass, output: pass };",
    "    props.ctx.commands.execute(command, { asset: { kind: \"audio\", title: \"音频素材探针\", width: 0, height: 0, bytes: 4, mimeType: \"audio/mpeg\", url: \"https://mock-canvas.invalid/e2e-asset.mp3\" }, position: { x: 200, y: 200 } }, { scope: props.ctx.scope }).then(() => setStatus(\"素材已插入\")).catch(() => setStatus(\"音频素材被拒绝\"));",
    "  };",
    "  return h(\"div\", { \"data-probe-panel\": \"1\", style: { borderRadius: \"16px\", padding: \"12px\", background: props.ctx.theme.toolbar.panel, border: \"1px solid \" + props.ctx.theme.toolbar.border, color: props.ctx.theme.node.text } },",
    "    h(\"input\", { \"data-probe-input\": \"1\", \"aria-label\": \"插件编辑内容\", defaultValue: \"插件编辑区\", style: { width: \"100%\", boxSizing: \"border-box\" } }),",
    "    h(\"button\", { \"data-probe-submit\": \"1\", type: \"button\", style: { marginTop: \"8px\" } }, \"提交生成\"),",
    "    h(\"button\", { \"data-probe-audio\": \"1\", type: \"button\", style: { marginLeft: \"8px\" }, onClick: insertAudio }, \"尝试插入音频\"),",
    "    h(\"button\", { \"data-probe-asset-audio\": \"1\", type: \"button\", style: { marginLeft: \"8px\" }, onClick: insertAssetAudio }, \"尝试插入音频素材\"),",
    "    status ? h(\"span\", { \"data-probe-status\": \"1\" }, status) : null",
    "  );",
    "}",
    "export default { contributions: [{ point: { id: \"builtin:nodes\" }, id: \"surface-probe:panel-node\", value: { type: \"surface-probe:panel-node\", title: \"插件面板探针\", icon: h(\"span\", null, \"P\"), defaultSize: { width: 260, height: 140 }, defaultMetadata: { content: \"\" }, Content: Content, Panel: Panel, hidePanel: false } }] };",
].join("\n");

const record = {
    package: { name: "canvas-plugin-surface-probe", version: "1.0.0", description: "云端界面裁剪 e2e 探针", infiniteCanvas: { id: probePluginId, name: "插件面板探针", client: "client.js" } },
    registry: "", enabled: true, installedAt: new Date().toISOString(), sourceId: "e2e",
};

export async function seedProbePlugin(page: Page) {
    await page.evaluate(async ({ record, source }) => {
        await new Promise<void>((resolve, reject) => {
            const request = indexedDB.open("infinite-canvas-v1-plugins");
            request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains("plugin-manager")) request.result.createObjectStore("plugin-manager"); };
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction("plugin-manager", "readwrite");
                tx.objectStore("plugin-manager").put([record], "installed");
                tx.objectStore("plugin-manager").put(source, "source:surface-probe:e2e");
                tx.oncomplete = () => { db.close(); resolve(); };
                tx.onerror = () => reject(tx.error);
            };
        });
    }, { record, source: sourceLines });
}

export function probeNode(id = "probe-node") {
    return { id, type: probeNodeType, title: "插件面板探针", position: { x: 160, y: 120 }, width: 260, height: 140, metadata: { content: "", status: "success" } };
}
