import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { probeNode, seedProbePlugin } from "./support/plugin-fixture";

/**
 * 云端界面裁剪的真实链路用例：菜单、Agent、配置页签、音频入口与只读插件面板。
 * 只写 group_id=3 / project_id=61；画布与 JSON 文件统一 e2e- 前缀并自清理。
 */
test.describe.configure({ mode: "serial" });

const groupId = "3";
const projectId = "61";
const cloudOrigin = "https://ucgc.le.com";
const cloudProxy = "http://127.0.0.1:8899";
const cloudBase = cloudOrigin + "/drama_forge/v1";
const token = process.env.CLOUD_SSO_TK;
const mockCanvasUrl = "https://mock-canvas.invalid/surface-canvas.json";
const imageBytes = readFileSync(fileURLToPath(new URL("../assets/packycode.png", import.meta.url)));

type CanvasItem = { id?: number; canvasId: string; title?: string; jsonUrl?: string; jsonFileId?: number; isOwner?: boolean };
type CloudEnvelope<T> = { code: number; message?: string; data: T };

async function useCloudLogin(context: BrowserContext) {
    test.skip(!token, "未设置 CLOUD_SSO_TK，跳过真实联调");
    await context.addCookies([{ name: "sso_tk", value: token!, domain: "ucgc.le.com", path: "/", secure: true, sameSite: "Lax" }]);
}

async function useCloudIds(page: Page) {
    await page.addInitScript(([groupId, projectId]) => {
        localStorage.setItem("group_id", groupId);
        localStorage.setItem("project_id", projectId);
    }, [groupId, projectId]);
}

function canvasPath(canvasId?: string) {
    return canvasId ? "/canvas?canvasId=" + encodeURIComponent(canvasId) : "/canvas";
}

function nowIso() { return new Date().toISOString(); }

function blankDocument(title: string) {
    return { schemaVersion: 1, id: projectId, title, nodes: [], connections: [], createdAt: nowIso(), updatedAt: nowIso() };
}

function documentWithNode(node: object, title: string) {
    return { schemaVersion: 1, id: projectId, title, nodes: [node], connections: [], createdAt: nowIso(), updatedAt: nowIso() };
}

async function seedCanvas(context: BrowserContext, canvasId: string, document: object, title: string) {
    const response = await context.request.post(cloudBase + "/canvases", {
        multipart: {
            project_id: projectId,
            canvas_id: canvasId,
            title,
            file: { name: "canvas.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(document)) },
        },
    });
    expect(response.ok()).toBeTruthy();
    const body = (await response.json()) as CloudEnvelope<CanvasItem>;
    expect(body.code, body.message).toBe(0);
    return body.data;
}

async function deleteCanvas(context: BrowserContext, canvasId: string, jsonFileId: number | undefined) {
    const response = await context.request.delete(cloudBase + "/canvases/" + encodeURIComponent(canvasId) + "?project_id=" + projectId);
    const body = response.ok() ? ((await response.json()) as CloudEnvelope<null>) : null;
    expect(body?.code, "清理画布 " + canvasId + " 失败：" + (body?.message ?? ("HTTP " + response.status()))).toBe(0);
    if (jsonFileId !== undefined) {
        const file = await context.request.delete(cloudBase + "/files/" + jsonFileId);
        const fileBody = file.ok() ? ((await file.json()) as CloudEnvelope<null>) : null;
        expect(fileBody?.code, "清理 JSON 文件失败：" + (fileBody?.message ?? ("HTTP " + file.status()))).toBe(0);
    }
}

async function waitForCanvasPage(page: Page) {
    await expect(page.getByTitle(/双击修改画布名称|他人画布，仅可查看/)).toBeVisible({ timeout: 20_000 });
}

async function expectCloudConfigTabs(page: Page) {
    await page.locator('[data-application-action="builtin:config"]').click();
    await expect(page.getByRole("tab", { name: "渠道" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("tab", { name: "偏好设置" })).toBeVisible();
    for (const name of ["Agent配置", "插件", "本地代理", "对象存储", "提示词来源", "本地存储"]) await expect(page.getByRole("tab", { name })).toHaveCount(0);
    await page.getByRole("tab", { name: "偏好设置" }).click();
    await expect(page.getByText("默认音频模型", { exact: true })).toHaveCount(0);
    await expect(page.getByText("音频声音", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "导入配置" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "导出配置" })).toHaveCount(0);
    await page.keyboard.press("Escape");
}

test("云端画布隐藏本地入口、音频节点与配置页签", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-surface-ui-" + Date.now();
    const seed = await seedCanvas(context, canvasId, blankDocument("e2e-surface-界面裁剪"), "e2e-surface-界面裁剪");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await expect(page.locator('[data-application-action="builtin:agent"]')).toHaveCount(0);
        await page.getByRole("button", { name: "打开画布菜单" }).click();
        await expect(page.getByText("主页", { exact: true })).toHaveCount(0);
        await expect(page.getByText("我的画布", { exact: true })).toHaveCount(0);
        await expect(page.getByText("导出当前画布", { exact: true })).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(page.locator('[data-canvas-action="create:audio"]')).toHaveCount(0);
        await expect(page.locator('[data-canvas-action="create:text"]')).toHaveCount(1);
        await page.getByRole("button", { name: "展开面板" }).click();
        await page.getByRole("combobox", { name: "节点类型" }).click();
        await expect(page.getByRole("option", { name: "音频" })).toHaveCount(0);
        await page.keyboard.press("Escape");
        await page.getByRole("button", { name: "资产", exact: true }).click();
        expect(await page.locator('aside input[type=file][accept^="image/*,video/*"]').getAttribute("accept")).not.toContain("audio");
        await expectCloudConfigTabs(page);
        await page.screenshot({ path: "test-results/cloud-surface-ui.png", fullPage: false });
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("云端上传音频文件被拒绝且不上传", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-surface-audio-" + Date.now();
    const seed = await seedCanvas(context, canvasId, blankDocument("e2e-surface-音频拒绝"), "e2e-surface-音频拒绝");
    const uploads: string[] = [];
    page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/files/upload")) uploads.push(request.url()); });
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        const [chooser] = await Promise.all([
            page.waitForEvent("filechooser"),
            page.locator('[data-canvas-action="builtin:upload"]').click(),
        ]);
        await chooser.setFiles({ name: "e2e-surface-audio.mp3", mimeType: "audio/mpeg", buffer: Buffer.from([0xff, 0xfb, 0x90, 0x64]) });
        await expect(page.getByText("云端画布暂不支持音频，请改用图片或视频。")).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]")).toHaveCount(0);
        expect(uploads, "音频不应发起上传").toHaveLength(0);
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("云端拖入音频文件被拒绝且不建节点", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-surface-drop-audio-" + Date.now();
    const seed = await seedCanvas(context, canvasId, blankDocument("e2e-surface-拖入音频拒绝"), "e2e-surface-拖入音频拒绝");
    const uploads: string[] = [];
    page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/files/upload")) uploads.push(request.url()); });
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        // 构造 DragEvent 直接拖入音频文件，验证画布层的拖入过滤与提示。
        await page.evaluate(() => {
            // 画布拖入事件挂在 InfiniteCanvas 的根容器上（relative h-full w-full select-none overflow-hidden）。
            const target = Array.from(document.querySelectorAll("main section div")).find((element) => ["relative", "h-full", "w-full", "select-none", "overflow-hidden"].every((name) => element.classList.contains(name)));
            if (!target) throw new Error("找不到画布容器");
            const transfer = new DataTransfer();
            transfer.items.add(new File([new Uint8Array([0xff, 0xfb, 0x90, 0x64])], "e2e-surface-drop.mp3", { type: "audio/mpeg" }));
            target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: 640, clientY: 360 }));
        });
        await expect(page.getByText("云端画布暂不支持音频，请改用图片或视频。")).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]")).toHaveCount(0);
        expect(uploads, "音频不应发起上传").toHaveLength(0);
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("云端素材面板过滤音频资产并拒绝添加", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-surface-assets-audio-" + Date.now();
    const seed = await seedCanvas(context, canvasId, blankDocument("e2e-surface-素材面板音频"), "e2e-surface-素材面板音频");
    const uploads: string[] = [];
    page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/files/upload")) uploads.push(request.url()); });
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        // 云端资产库是本机元数据，按项目分区；直接写入项目 61 的资产库，验证面板过滤与插入拒绝。
        await page.evaluate(async (key) => {
            await new Promise<void>((resolve, reject) => {
                const request = indexedDB.open("infinite-canvas-v1");
                request.onerror = () => reject(request.error);
                request.onsuccess = () => {
                    const db = request.result;
                    const tx = db.transaction("app_state", "readwrite");
                    const now = new Date().toISOString();
                    const audio = { id: "e2e-audio-asset", title: "e2e-audio-asset", coverUrl: "", createdAt: now, updatedAt: now, kind: "audio", data: { width: 0, height: 0, bytes: 4, mimeType: "audio/mpeg", url: "https://mock-canvas.invalid/e2e-audio-asset.mp3" } };
                    const text = { id: "e2e-text-asset", title: "e2e-text-asset", coverUrl: "", createdAt: now, updatedAt: now, kind: "text", data: { content: "e2e 文本资产" } };
                    tx.objectStore("app_state").put(JSON.stringify({ state: { assets: [audio, text], folders: [] }, version: 0 }), key);
                    tx.oncomplete = () => { db.close(); resolve(); };
                    tx.onerror = () => reject(tx.error);
                };
            });
        }, "infinite-canvas:asset_store:project:61");
        await page.reload();
        await waitForCanvasPage(page);
        await page.getByRole("button", { name: "展开面板" }).click();
        await page.getByRole("button", { name: "资产", exact: true }).click();
        const search = page.locator('aside input[placeholder="搜索资产"]');
        await search.fill("e2e-audio-asset");
        await expect(page.getByText("没有找到资产", { exact: true })).toBeVisible({ timeout: 20_000 });
        await search.fill("e2e-text-asset");
        await expect(page.getByText("e2e 文本资产", { exact: true })).toBeVisible({ timeout: 20_000 });
        await search.fill("");
        const [chooser] = await Promise.all([
            page.waitForEvent("filechooser"),
            page.getByRole("button", { name: "添加", exact: true }).click(),
        ]);
        await chooser.setFiles({ name: "e2e-surface-asset-audio.mp3", mimeType: "audio/mpeg", buffer: Buffer.from([0xff, 0xfb, 0x90, 0x64]) });
        await expect(page.getByText("云端画布暂不支持音频，请改用图片或视频。")).toBeVisible({ timeout: 20_000 });
        await search.fill("e2e-surface-asset-audio");
        await expect(page.getByText("没有找到资产", { exact: true })).toBeVisible({ timeout: 20_000 });
        expect(uploads, "音频不应发起上传").toHaveLength(0);
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("云端素材插入命令拒绝音频", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-surface-asset-insert-" + Date.now();
    const seed = await seedCanvas(context, canvasId, documentWithNode(probeNode(), "e2e-surface-素材插入拒绝"), "e2e-surface-素材插入拒绝");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await seedProbePlugin(page);
        await page.reload();
        await waitForCanvasPage(page);
        const node = page.locator("[data-node-id=probe-node]");
        await expect(node).toBeVisible({ timeout: 20_000 });
        await node.click();
        await expect(page.locator('[data-probe-panel="1"]')).toBeVisible({ timeout: 20_000 });
        await page.locator('[data-probe-asset-audio="1"]').click();
        await expect(page.getByText("音频素材被拒绝", { exact: true })).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]")).toHaveCount(1);
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("云端插件不能新增音频节点", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-surface-plugin-audio-" + Date.now();
    const seed = await seedCanvas(context, canvasId, documentWithNode(probeNode(), "e2e-surface-插件拒绝音频"), "e2e-surface-插件拒绝音频");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await seedProbePlugin(page);
        await page.reload();
        await waitForCanvasPage(page);
        const node = page.locator("[data-node-id=probe-node]");
        await expect(node).toBeVisible({ timeout: 20_000 });
        await node.click();
        await expect(page.locator('[data-probe-panel="1"]')).toBeVisible({ timeout: 20_000 });
        await page.locator('[data-probe-audio="1"]').click();
        await expect(page.getByText("音频节点被拒绝", { exact: true })).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]")).toHaveCount(1);
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("只读画布的第三方插件面板被禁用且可关闭", async ({ page }) => {
    await useCloudIds(page);
    const canvasId = "e2e-surface-plugin-readonly-" + Date.now();
    await page.route("**/drama_forge/v1/projects/61", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { id: Number(projectId), projectKind: 2 } }) }));
    await page.route("**/drama_forge/v1/canvases*", (route) => {
        if (route.request().method() !== "GET") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: null }) });
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { total: 1, page: 1, pageSize: 200, list: [{ canvasId, projectId: Number(projectId), title: "e2e-surface-只读插件", jsonUrl: mockCanvasUrl, isOwner: false }] } }) });
    });
    await page.route("**/general/v1/api/models", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, msg: "success", data: { models: [{ id: "mock-text", name: "e2e-mock-model", capability: "text" }] } }) }));
    await page.route("**/drama_forge/v1/canvas/health*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { groupId: 3, groupName: "e2e 测试组", balance: 0 } }) }));
    await page.route(mockCanvasUrl, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(documentWithNode(probeNode(), "e2e-surface-只读插件")) }));
    await page.goto(canvasPath(canvasId));
    await expect(page.getByText("他人画布，仅可查看", { exact: true })).toBeVisible({ timeout: 20_000 });
    await seedProbePlugin(page);
    await page.reload();
    await expect(page.getByText("他人画布，仅可查看", { exact: true })).toBeVisible({ timeout: 20_000 });
    const node = page.locator("[data-node-id=probe-node]");
    await expect(node).toBeVisible({ timeout: 20_000 });
    await node.click();
    const readonly = page.locator('[data-plugin-panel-readonly="true"]');
    await expect(readonly).toBeVisible({ timeout: 20_000 });
    await expect(readonly.getByRole("status")).toContainText("只读查看");
    await expect(page.locator('[data-probe-input="1"]')).toBeDisabled();
    await expect(page.locator('[data-probe-submit="1"]')).toBeDisabled();
    await expect(page.locator('[data-probe-audio="1"]')).toBeDisabled();
    await page.screenshot({ path: "test-results/cloud-surface-plugin-readonly.png", fullPage: false });
    await readonly.getByRole("button", { name: "关闭面板" }).click();
    await expect(readonly).toHaveCount(0);
});

test("测试项目没有残留的 e2e 画布", async ({ context }) => {
    await useCloudLogin(context);
    const response = await context.request.get(cloudBase + "/canvases?project_id=" + projectId + "&page=1&pageSize=200");
    expect(response.ok()).toBeTruthy();
    const body = (await response.json()) as CloudEnvelope<{ list?: CanvasItem[] }>;
    expect(body.code, body.message).toBe(0);
    const leftovers = (body.data.list ?? []).filter((item) => item.canvasId.startsWith("e2e-surface-"));
    expect(leftovers.map((item) => item.canvasId), "测试项目仍有未清理的 e2e 画布").toEqual([]);
});
