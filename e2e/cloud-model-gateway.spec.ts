import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * 云端模型网关的真实链路用例：只读渠道页、模型清单、余额、清单失败重试、
 * 文本节点参考内容裁剪与网关请求契约。
 * 只读 group_id=3 / project_id=61；种子画布统一 e2e- 前缀并在 finally 删除。
 */
test.describe.configure({ mode: "serial" });

const groupId = "3";
const projectId = "61";
const cloudOrigin = "https://ucgc.le.com";
const cloudBase = cloudOrigin + "/drama_forge/v1";
const cloudGeneralBase = cloudOrigin + "/general/v1";
const token = process.env.CLOUD_SSO_TK;

type CanvasItem = { id?: number; canvasId: string; title?: string; jsonUrl?: string; jsonFileId?: number; isOwner?: boolean };
type CloudEnvelope<T> = { code: number; message?: string; data: T };
type GatewayModel = { id?: string; name: string; capability: string };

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

function canvasPath(canvasId: string) {
    return "/canvas?canvasId=" + encodeURIComponent(canvasId);
}

function nowIso() { return new Date().toISOString(); }

function documentWithGraph(nodes: object[], connections: object[] = []) {
    return { schemaVersion: 1, id: projectId, title: "e2e-gateway", nodes, connections, createdAt: nowIso(), updatedAt: nowIso() };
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

async function openChannelTab(page: Page) {
    await page.locator('[data-application-action="builtin:config"]').click();
    const tab = page.getByRole("tab", { name: "渠道" });
    await expect(tab).toBeVisible({ timeout: 20_000 });
    await tab.click();
}

function mockModels(models: GatewayModel[]) {
    return JSON.stringify({ code: 0, msg: "success", data: { models } });
}

async function readRealModels(context: BrowserContext) {
    const response = await context.request.get(cloudGeneralBase + "/api/models");
    expect(response.ok()).toBeTruthy();
    const body = (await response.json()) as CloudEnvelope<{ models: GatewayModel[] }>;
    expect(body.code, body.message).toBe(0);
    const seen = new Set<string>();
    return body.data.models.filter((model) => {
        if (!model.name || model.capability === "audio" || !["text", "image", "video"].includes(model.capability) || seen.has(model.name)) return false;
        seen.add(model.name);
        return true;
    });
}

function textNode(id: string, x: number, y: number) {
    return { id, type: "text", title: "文本", position: { x, y }, width: 340, height: 240, metadata: { prompt: "", content: "", status: "idle" } };
}

function imageNode(id: string, x: number, y: number, storageKey?: string) {
    return { id, type: "image", title: "图片", position: { x, y }, width: 320, height: 320, metadata: { prompt: "", status: "success", ...(storageKey ? { storageKey, mimeType: "image/png" } : {}) } };
}

test("云端渠道页只读并展示真实模型清单与团队余额", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const models = await readRealModels(context);
    expect(models.length).toBeGreaterThan(0);
    expect(models.every((model) => model.capability !== "audio")).toBeTruthy();
    const canvasId = "e2e-gateway-readonly-" + Date.now();
    const seed = await seedCanvas(context, canvasId, documentWithGraph([]), "e2e-gateway-只读网关");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await openChannelTab(page);
        await expect(page.locator("[data-cloud-gateway]")).toBeVisible();
        await expect(page.getByText("系统网关", { exact: true })).toBeVisible();
        await expect(page.getByText("团队余额（站内代币）", { exact: true })).toBeVisible();
        await expect(page.locator("[data-cloud-balance]")).not.toContainText("余额不可用");
        for (const name of ["新增渠道", "API Key", "服务地址", "拉取模型列表", "赞助商渠道", "音频"]) {
            await expect(page.getByText(name, { exact: true })).toHaveCount(0);
        }
        await expect(page.locator("[data-cloud-model]")).toHaveCount(models.length);
        await page.screenshot({ path: "test-results/cloud-gateway-readonly.png", fullPage: false });
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("云端模型清单加载失败后可重新加载", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-gateway-retry-" + Date.now();
    const seed = await seedCanvas(context, canvasId, documentWithGraph([]), "e2e-gateway-清单重试");
    await page.route("**/general/v1/api/models", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: 50001, message: "e2e 网关不可用", data: null }) }));
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await openChannelTab(page);
        await expect(page.locator("[data-cloud-gateway-error]")).toBeVisible();
        await expect(page.getByText("e2e 网关不可用", { exact: false })).toBeVisible();
        await expect(page.locator("[data-cloud-model]")).toHaveCount(0);
        await page.unroute("**/general/v1/api/models");
        await page.getByRole("button", { name: "重新加载模型" }).click();
        await expect(page.locator("[data-cloud-model]")).toHaveCount(await readRealModels(context).then((models) => models.length), { timeout: 30_000 });
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("云端文本节点隐藏参考内容并只提交文字", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    await page.route("**/general/v1/api/models", (route) => route.fulfill({ status: 200, contentType: "application/json", body: mockModels([{ id: "e2e-gateway-text", name: "e2e-not-a-model", capability: "text" }]) }));
    const canvasId = "e2e-gateway-text-" + Date.now();
    const seed = await seedCanvas(context, canvasId, documentWithGraph([textNode("text-1", 320, 200)]), "e2e-gateway-文本裁剪");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        const node = page.locator('[data-node-id="text-1"]');
        await node.click();
        const panel = page.locator('[data-node-panel="text-1"]');
        await expect(panel).toBeVisible({ timeout: 20_000 });
        await expect(panel.getByText("参考内容", { exact: true })).toHaveCount(0);
        await expect(panel.getByTitle("从画布选择参考节点")).toHaveCount(0);
        await panel.getByRole("button", { name: "放大编辑" }).click();
        const dialog = page.getByRole("dialog", { name: "编辑提示词" });
        await expect(dialog).toBeVisible();
        await expect(dialog.getByText("参考内容", { exact: true })).toHaveCount(0);
        await page.keyboard.press("Escape");
        await panel.locator('[contenteditable="true"]').click();
        await page.keyboard.type("e2e-gateway-text");
        const requestPromise = page.waitForResponse((response) => response.url().includes("/general/v1/responses") && response.request().method() === "POST", { timeout: 30_000 });
        await panel.getByRole("button", { name: "生成" }).click();
        const response = await requestPromise;
        const body = JSON.parse(response.request().postData() ?? "{}") as { model?: string; input?: string; group_id?: number; project_id?: number };
        expect(body.model).toBe("e2e-not-a-model");
        expect(body.input).toContain("e2e-gateway-text");
        expect(body.group_id).toBe(Number(groupId));
        expect(body.project_id).toBe(Number(projectId));
        expect(response.request().headers()["authorization"]).toBeUndefined();
        expect(response.ok()).toBeFalsy();
        await expect(node.locator(".text-destructive")).toBeVisible({ timeout: 30_000 });
        await page.screenshot({ path: "test-results/cloud-gateway-text.png", fullPage: false });
    } finally {
        await page.unroute("**/general/v1/api/models");
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("云端图片与视频请求按网关契约提交", async ({ page, context }) => {
    test.setTimeout(90_000);
    await useCloudLogin(context);
    await useCloudIds(page);
    await page.route("**/general/v1/api/models", (route) => route.fulfill({ status: 200, contentType: "application/json", body: mockModels([
        { id: "e2e-gateway-image", name: "e2e-image-model", capability: "image" },
        { id: "e2e-gateway-video", name: "e2e-video-model", capability: "video" },
        { id: "e2e-gateway-text", name: "e2e-text-model", capability: "text" },
    ]) }));
    const imageBodies: Array<Record<string, unknown>> = [];
    const videoBodies: Array<Record<string, unknown>> = [];
    await page.route("**/general/v1/images/generations", (route) => {
        imageBodies.push(JSON.parse(route.request().postData() ?? "{}") as Record<string, unknown>);
        return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: { message: "e2e-image-contract", type: "invalid_request_error", code: "invalid_value" } }) });
    });
    await page.route("**/general/v1/videos", (route) => {
        videoBodies.push(JSON.parse(route.request().postData() ?? "{}") as Record<string, unknown>);
        return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: { message: "e2e-video-contract", type: "invalid_request_error", code: "invalid_value" } }) });
    });
    const canvasId = "e2e-gateway-contract-" + Date.now();
    const document = documentWithGraph([
        imageNode("image-1", 240, 200, "e2e-gateway-reference"),
        imageNode("image-2", 240, 520, "e2e-gateway-reference"),
        { id: "video-1", type: "video", title: "视频", position: { x: 700, y: 400 }, width: 360, height: 240, metadata: { prompt: "", status: "idle" } },
    ], [{ id: "e2e-connection-1", fromNodeId: "image-2", toNodeId: "video-1" }]);
    const seed = await seedCanvas(context, canvasId, document, "e2e-gateway-请求契约");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await page.locator('[data-node-id="image-1"]').click();
        const imagePanel = page.locator('[data-node-panel="image-1"]');
        await expect(imagePanel).toBeVisible({ timeout: 20_000 });
        await imagePanel.locator('[contenteditable="true"]').click();
        await page.keyboard.type("e2e-image-prompt");
        await imagePanel.getByRole("button", { name: "生成" }).click();
        await expect.poll(() => imageBodies.length, { timeout: 30_000 }).toBeGreaterThan(0);
        expect(imageBodies[0].model).toBe("e2e-image-model");
        expect(imageBodies[0].prompt).toContain("e2e-image-prompt");
        expect(imageBodies[0].group_id).toBe(Number(groupId));
        expect(imageBodies[0].project_id).toBe(Number(projectId));
        await expect(page.getByText("e2e-image-contract", { exact: false })).toBeVisible({ timeout: 30_000 });

        await page.locator('[data-node-id="video-1"]').click();
        const videoPanel = page.locator('[data-node-panel="video-1"]');
        await expect(videoPanel).toBeVisible({ timeout: 20_000 });
        await expect(videoPanel.getByText("首尾帧模式", { exact: true })).toHaveCount(0);
        await videoPanel.locator('[contenteditable="true"]').click();
        await page.keyboard.type("e2e-video-prompt");
        await videoPanel.getByRole("button", { name: "生成" }).click();
        await expect.poll(() => videoBodies.length, { timeout: 30_000 }).toBe(1);
        expect(videoBodies[0].model).toBe("e2e-video-model");
        expect(videoBodies[0].group_id).toBe(Number(groupId));
        expect(videoBodies[0].project_id).toBe(Number(projectId));
        const content = videoBodies[0].content as Array<Record<string, unknown>>;
        expect(content.find((item) => item.type === "text")?.text).toContain("e2e-video-prompt");
        const imagePart = content.find((item) => item.type === "image_url");
        expect(imagePart?.role).toBe("reference_image");
        expect((imagePart?.image_url as { url?: string } | undefined)?.url).toBe("e2e-gateway-reference");
        expect(videoBodies[0].generate_audio).toBeUndefined();
        expect(videoBodies[0].watermark).toBeUndefined();
        await expect(page.getByText("e2e-video-contract", { exact: false })).toBeVisible({ timeout: 30_000 });
        await page.screenshot({ path: "test-results/cloud-gateway-contract.png", fullPage: false });
    } finally {
        await page.unroute("**/general/v1/api/models");
        await page.unroute("**/general/v1/images/generations");
        await page.unroute("**/general/v1/videos");
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("云端网关按状态提示余额不足与上游故障", async ({ page, context }) => {
    test.setTimeout(60_000);
    await useCloudLogin(context);
    await useCloudIds(page);
    await page.route("**/general/v1/api/models", (route) => route.fulfill({ status: 200, contentType: "application/json", body: mockModels([{ id: "e2e-gateway-text", name: "e2e-text-model", capability: "text" }]) }));
    let status = 429;
    let message = "团队余额不足，无法提交";
    await page.route("**/general/v1/responses", (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify({ error: { message, type: status === 429 ? "insufficient_quota" : "api_error", code: status === 429 ? "insufficient_quota" : "server_error" } }) }));
    const canvasId = "e2e-gateway-errors-" + Date.now();
    const seed = await seedCanvas(context, canvasId, documentWithGraph([textNode("text-1", 320, 200)]), "e2e-gateway-错误提示");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await page.locator('[data-node-id="text-1"]').click();
        const panel = page.locator('[data-node-panel="text-1"]');
        await expect(panel).toBeVisible({ timeout: 20_000 });
        await panel.locator('[contenteditable="true"]').click();
        await page.keyboard.type("e2e-gateway-error");
        const first = page.waitForResponse((response) => response.url().includes("/general/v1/responses") && response.request().method() === "POST", { timeout: 20_000 });
        await panel.getByRole("button", { name: "生成" }).click();
        expect((await first).status()).toBe(429);
        await expect(page.locator('[data-node-id="text-1"]').getByText("团队余额不足，无法提交", { exact: false })).toBeVisible({ timeout: 20_000 });

        status = 503;
        message = "服务繁忙，请稍后再试";
        const second = page.waitForResponse((response) => response.url().includes("/general/v1/responses") && response.request().method() === "POST", { timeout: 20_000 });
        await panel.getByRole("button", { name: "生成" }).click();
        expect((await second).status()).toBe(503);
        await expect(page.locator('[data-node-id="text-1"]').getByText("服务繁忙，请稍后再试", { exact: false })).toBeVisible({ timeout: 20_000 });
        await expect(page).toHaveURL(/\/canvas/);
        // 失败状态会触发一次自动保存；等它落盘后再清理，避免清理后被迟到的保存重新建出画布。
        await expect(page.getByText("已保存", { exact: true })).toBeVisible({ timeout: 20_000 });
    } finally {
        await page.unroute("**/general/v1/api/models");
        await page.unroute("**/general/v1/responses");
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

async function readCanvasDocument(context: BrowserContext, canvasId: string) {
    const response = await context.request.get(cloudBase + "/canvases?project_id=" + projectId + "&pageSize=200");
    const body = (await response.json()) as CloudEnvelope<{ list: CanvasItem[] }>;
    const item = body.data.list.find((entry) => entry.canvasId === canvasId);
    if (!item?.jsonUrl) throw new Error("未找到画布 " + canvasId + " 的 JSON 地址");
    return (await context.request.get(item.jsonUrl)).json() as Promise<{ nodes?: Array<{ id: string; metadata?: { content?: string; storageKey?: string } }> }>;
}

// 网关同步接口的后端代理时长已调整为 600s（文档要求 ≥180s），文本成功路径默认验证。
test("真实网关文本生成成功并写回画布", async ({ page, context }) => {
    // 文档要求同步接口客户端等待 ≥180s（上游 150/165s、网关 180s），用例整体留到 240s。
    test.setTimeout(240_000);
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-gateway-real-" + Date.now();
    const seed = await seedCanvas(context, canvasId, documentWithGraph([textNode("real-1", 320, 200)]), "e2e-真实文本生成");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await page.locator('[data-node-id="real-1"]').click();
        const panel = page.locator('[data-node-panel="real-1"]');
        await expect(panel).toBeVisible({ timeout: 20_000 });
        await panel.locator('[contenteditable="true"]').click();
        await page.keyboard.type("用一句话介绍无限画布");
        const request = page.waitForResponse((response) => response.url().includes("/general/v1/responses") && response.request().method() === "POST", { timeout: 200_000 });
        await panel.getByRole("button", { name: "生成" }).click();
        const response = await request;
        expect(response.status()).toBe(200);
        await expect.poll(async () => {
            const document = await readCanvasDocument(context, canvasId);
            return (document.nodes?.find((node) => node.id === "real-1")?.metadata?.content ?? "").trim().length;
        }, { timeout: 200_000, intervals: [3000] }).toBeGreaterThan(0);
        const generated = (await readCanvasDocument(context, canvasId)).nodes?.find((node) => node.id === "real-1")?.metadata?.content ?? "";
        expect(generated).not.toBe("用一句话介绍无限画布");
        await page.screenshot({ path: "test-results/cloud-gateway-real-text.png", fullPage: false });
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("真实网关图片生成成功并写回画布", async ({ page, context }) => {
    test.setTimeout(300_000);
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-gateway-real-image-" + Date.now();
    // 节点上固定为文档验证可用的 pro 模型，避免清单默认值变化影响真实出图用例。
    const seed = await seedCanvas(context, canvasId, documentWithGraph([{ id: "img-1", type: "image", title: "图片", position: { x: 240, y: 200 }, width: 320, height: 320, metadata: { prompt: "", status: "idle", model: "Doubao-seedream-5.0-pro" } }]), "e2e-真实图片生成");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await page.locator('[data-node-id="img-1"]').click();
        const panel = page.locator('[data-node-panel="img-1"]');
        await expect(panel).toBeVisible({ timeout: 20_000 });
        await panel.locator('[contenteditable="true"]').click();
        await page.keyboard.type("古风武侠风格，中年男子，身穿深色棉袍，头戴斗笠");
        const request = page.waitForResponse((response) => response.url().includes("/general/v1/images/generations") && response.request().method() === "POST", { timeout: 220_000 });
        await panel.getByRole("button", { name: "生成" }).click();
        const response = await request;
        const responseText = await response.text();
        expect(response.status(), "请求体=" + (response.request().postData() ?? "{}") + " 响应=" + responseText).toBe(200);
        await expect.poll(async () => {
            const document = await readCanvasDocument(context, canvasId);
            return (document.nodes?.find((node) => node.id === "img-1")?.metadata?.storageKey ?? "").length;
        }, { timeout: 220_000, intervals: [3000] }).toBeGreaterThan(0);
        await page.screenshot({ path: "test-results/cloud-gateway-real-image.png", fullPage: false });
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

// 视频生成会真实计费（一次数元），默认关闭，用 CLOUD_REAL_VIDEO=1 开启。
test("真实网关视频生成成功并写回画布", async ({ page, context }) => {
    test.skip(!process.env.CLOUD_REAL_VIDEO, "未设置 CLOUD_REAL_VIDEO，跳过真实视频生成");
    test.setTimeout(480_000);
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = "e2e-gateway-real-video-" + Date.now();
    const seed = await seedCanvas(context, canvasId, documentWithGraph([{ id: "vid-1", type: "video", title: "视频", position: { x: 700, y: 300 }, width: 360, height: 240, metadata: { prompt: "", status: "idle", model: "Doubao-Seedance-2.0-pro", seconds: "4", vquality: "720p" } }]), "e2e-真实视频生成");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await page.locator('[data-node-id="vid-1"]').click();
        const panel = page.locator('[data-node-panel="vid-1"]');
        await expect(panel).toBeVisible({ timeout: 20_000 });
        await panel.locator('[contenteditable="true"]').click();
        await page.keyboard.type("夜色长安城，镜头缓慢推进，电影感光影");
        const request = page.waitForResponse((response) => response.url().includes("/general/v1/videos") && response.request().method() === "POST", { timeout: 220_000 });
        await panel.getByRole("button", { name: "生成" }).click();
        const response = await request;
        const responseText = await response.text();
        expect(response.status(), "请求体=" + (response.request().postData() ?? "{}") + " 响应=" + responseText).toBe(200);
        let storageKey = "";
        await expect.poll(async () => {
            const document = await readCanvasDocument(context, canvasId);
            storageKey = document.nodes?.find((node) => node.id === "vid-1")?.metadata?.storageKey ?? "";
            return storageKey.length;
        }, { timeout: 420_000, intervals: [5000] }).toBeGreaterThan(0);
        // 刷新后节点仍带着已保存的视频对象键，并能从云端重新读取。
        await page.reload();
        await waitForCanvasPage(page);
        await expect(page.locator('[data-node-id="vid-1"]')).toBeVisible({ timeout: 20_000 });
        await expect(page.getByText("无法核实视频任务原来使用的连接", { exact: false })).toHaveCount(0);
        const reloaded = await readCanvasDocument(context, canvasId).then((document) => document.nodes?.find((node) => node.id === "vid-1")?.metadata?.storageKey ?? "");
        expect(reloaded).toBe(storageKey);
        await page.screenshot({ path: "test-results/cloud-gateway-real-video.png", fullPage: false });
    } finally {
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("生成后余额不自动刷新，重新打开渠道页才更新", async ({ page, context }) => {
    test.setTimeout(120_000);
    await useCloudLogin(context);
    await useCloudIds(page);
    let healthCalls = 0;
    let balance = 100;
    await page.route("**/general/v1/api/models", (route) => route.fulfill({ status: 200, contentType: "application/json", body: mockModels([{ id: "e2e-gateway-text", name: "e2e-text-model", capability: "text" }]) }));
    await page.route("**/drama_forge/v1/canvas/health*", (route) => {
        healthCalls += 1;
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { groupId: Number(groupId), groupName: "e2e 测试组", balance } }) });
    });
    await page.route("**/general/v1/responses", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "e2e-balance-result" }] }] }) }));
    const canvasId = "e2e-gateway-balance-" + Date.now();
    const seed = await seedCanvas(context, canvasId, documentWithGraph([textNode("text-1", 320, 200)]), "e2e-gateway-余额刷新");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await openChannelTab(page);
        await expect(page.locator("[data-cloud-balance]")).toContainText("100");
        await page.keyboard.press("Escape");
        const callsAfterOpen = healthCalls;
        await page.locator('[data-node-id="text-1"]').click();
        const panel = page.locator('[data-node-panel="text-1"]');
        await expect(panel).toBeVisible({ timeout: 20_000 });
        await panel.locator('[contenteditable="true"]').click();
        await page.keyboard.type("e2e-balance-prompt");
        const response = page.waitForResponse((item) => item.url().includes("/general/v1/responses") && item.request().method() === "POST", { timeout: 30_000 });
        await panel.getByRole("button", { name: "生成" }).click();
        expect((await response).status()).toBe(200);
        await expect(page.locator('[data-node-id="text-1"]').getByText("e2e-balance-result", { exact: false })).toBeVisible({ timeout: 20_000 });
        await expect(page.getByText("已保存", { exact: true })).toBeVisible({ timeout: 20_000 });
        expect(healthCalls, "生成后不应自动刷新余额").toBe(callsAfterOpen);
        balance = 90;
        await openChannelTab(page);
        await expect(page.locator("[data-cloud-balance]")).toContainText("90");
        expect(healthCalls).toBeGreaterThan(callsAfterOpen);
    } finally {
        await page.unroute("**/general/v1/api/models");
        await page.unroute("**/drama_forge/v1/canvas/health*");
        await page.unroute("**/general/v1/responses");
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});

test("网关请求 401 时跳转登录页", async ({ page, context }) => {
    test.setTimeout(90_000);
    await useCloudLogin(context);
    await useCloudIds(page);
    await page.route("**/general/v1/api/models", (route) => route.fulfill({ status: 200, contentType: "application/json", body: mockModels([{ id: "e2e-gateway-text", name: "e2e-text-model", capability: "text" }]) }));
    await page.route("**/general/v1/responses", (route) => route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ error: { message: "账号未登录", code: "invalid_api_key" } }) }));
    // 跳转登录页会触发页面隐藏立即保存；禁止页面保存，避免清理后又被迟到的保存重建画布。
    await page.route("**/drama_forge/v1/canvases*", (route) => route.request().method() === "POST" ? route.abort() : route.continue());
    await page.route("https://ucgc.le.com/", (route) => route.fulfill({ status: 200, body: "login" }));
    const canvasId = "e2e-gateway-unauth-" + Date.now();
    // 预置提示词而不在页面输入：避免修改文档触发自动保存，跳转时不会因页面隐藏保存而重建画布。
    const seed = await seedCanvas(context, canvasId, documentWithGraph([{ ...textNode("text-1", 320, 200), metadata: { prompt: "e2e-gateway-unauth", content: "", status: "idle" } }]), "e2e-gateway-未登录");
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await page.locator('[data-node-id="text-1"]').click();
        const panel = page.locator('[data-node-panel="text-1"]');
        await expect(panel).toBeVisible({ timeout: 20_000 });
        await panel.getByRole("button", { name: "生成" }).click();
        await page.waitForURL(/^https:\/\/ucgc\.le\.com\/?$/, { timeout: 20_000 });
    } finally {
        await page.unroute("**/general/v1/api/models");
        await page.unroute("**/general/v1/responses");
        // 保留保存拦截等一小段时间，确保跳转时触发的延迟保存被拦下，再清理画布。
        await page.waitForTimeout(1000);
        await page.unroute("**/drama_forge/v1/canvases*");
        await deleteCanvas(context, canvasId, seed.jsonFileId);
    }
});
