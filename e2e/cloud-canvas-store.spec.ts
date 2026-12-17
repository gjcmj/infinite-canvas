import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";

/**
 * 云端画布保存的真实链路用例。
 * 只写 group_id=3 / project_id=61；新建画布的标识通过测试会话随机源固定为 e2e- 前缀，
 * 每个写用例结束按标识删除画布与对应 JSON 文件，清理失败直接断言失败。
 */
test.describe.configure({ mode: "serial" });

const groupId = "3";
const projectId = "61";
const cloudBase = "https://ucgc.le.com/drama_forge/v1";
const token = process.env.CLOUD_SSO_TK;
const mockCanvasUrl = "https://mock-canvas.invalid/canvas.json";

type CanvasItem = { id?: number; canvasId: string; title?: string; jsonUrl?: string; jsonFileId?: number; isOwner?: boolean; updatedAt?: string };
type CloudEnvelope<T> = { code: number; message?: string; data: T };

async function useCloudLogin(context: BrowserContext) {
    test.skip(!token, "未设置 CLOUD_SSO_TK，跳过真实联调");
    await context.addCookies([{ name: "sso_tk", value: token!, domain: "ucgc.le.com", path: "/", secure: true, sameSite: "Lax" }]);
}

async function withContext(page: Page, canvasId?: string) {
    await page.addInitScript(
        ([groupId, projectId]) => {
            localStorage.setItem("group_id", groupId);
            localStorage.setItem("project_id", projectId);
        },
        [groupId, projectId],
    );
    return canvasId ? `/canvas?canvasId=${encodeURIComponent(canvasId)}` : "/canvas";
}

/**
 * 新建画布的 id 由前端 nanoid 生成；测试在页面脚本运行前固定随机源，
 * 让本次会话生成的所有 id 统一带 e2e- 前缀。只存在于测试脚本，不进入业务代码。
 */
async function useE2eIds(page: Page, seed: string) {
    await page.addInitScript((seed: string) => {
        const alphabet = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict";
        const native = crypto.getRandomValues.bind(crypto);
        let counter = 0;
        const rewrite = (array: ArrayBufferView) => {
            const size = array.byteLength;
            if (size < 8) return native(array as Uint8Array);
            counter += 1;
            const target = (`e2e-${seed}-${counter}` + "0".repeat(64)).slice(0, size);
            const view = array as Uint8Array;
            for (let index = 0; index < size; index += 1) {
                view[index] = alphabet.indexOf(target[size - 1 - index]);
            }
            return array;
        };
        Object.defineProperty(crypto, "getRandomValues", { configurable: true, value: rewrite });
    }, seed);
}

function blankDocument(title: string) {
    const now = new Date().toISOString();
    return { schemaVersion: 1, id: String(projectId), title, nodes: [], connections: [], createdAt: now, updatedAt: now };
}

function textNodeDocument(title: string) {
    const now = new Date().toISOString();
    return {
        schemaVersion: 1, id: String(projectId), title,
        nodes: [{ id: "node-readonly", type: "text", title: "只读文本", position: { x: 120, y: 120 }, width: 320, height: 240, metadata: { content: "只读内容", status: "success" } }],
        connections: [], createdAt: now, updatedAt: now,
    };
}

async function seedCanvas(context: BrowserContext, canvasId: string, title: string) {
    const response = await context.request.post(`${cloudBase}/canvases`, {
        multipart: {
            project_id: projectId,
            canvas_id: canvasId,
            title,
            file: { name: "canvas.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(blankDocument(title))) },
        },
    });
    expect(response.ok()).toBeTruthy();
    const body = (await response.json()) as CloudEnvelope<CanvasItem>;
    expect(body.code, body.message).toBe(0);
    return body.data;
}

async function listCanvases(context: BrowserContext) {
    const response = await context.request.get(`${cloudBase}/canvases?project_id=${projectId}&page=1&pageSize=200`);
    expect(response.ok()).toBeTruthy();
    const body = (await response.json()) as CloudEnvelope<{ list?: CanvasItem[] }>;
    expect(body.code, body.message).toBe(0);
    return body.data.list ?? [];
}

async function canvasDocument(context: BrowserContext, jsonUrl: string) {
    const response = await context.request.get(jsonUrl);
    expect(response.ok()).toBeTruthy();
    return (await response.json()) as { title?: string; nodes?: unknown[]; connections?: unknown[] };
}

async function deleteCanvas(context: BrowserContext, canvasId: string, jsonFileIds: (number | undefined)[]) {
    const response = await context.request.delete(`${cloudBase}/canvases/${encodeURIComponent(canvasId)}?project_id=${projectId}`);
    const accepted = response.ok() ? ((await response.json()) as CloudEnvelope<null>) : null;
    expect(accepted?.code, `清理画布 ${canvasId} 失败：${accepted?.message ?? `HTTP ${response.status()}`}`).toBe(0);
    for (const fileId of [...new Set(jsonFileIds)]) {
        if (fileId === undefined) continue;
        const file = await context.request.delete(`${cloudBase}/files/${fileId}`);
        const removed = file.ok() ? ((await file.json()) as CloudEnvelope<null>) : null;
        expect(removed?.code, `清理文件 ${fileId} 失败：${removed?.message ?? `HTTP ${file.status()}`}`).toBe(0);
    }
}

async function canvasItem(context: BrowserContext, canvasId: string) {
    return (await listCanvases(context)).find((item) => item.canvasId === canvasId) ?? null;
}

async function waitForCanvasPage(page: Page) {
    await expect(page.getByTitle(/双击修改画布名称|他人画布，仅可查看/)).toBeVisible({ timeout: 20_000 });
}

async function waitSaved(page: Page) {
    await expect(page.getByText("已保存", { exact: true })).toBeVisible({ timeout: 20_000 });
}

async function waitSaveResponse(page: Page, action: () => Promise<void>) {
    const response = page.waitForResponse(
        (request) => request.request().method() === "POST" && request.url().includes("/drama_forge/v1/canvases"),
        { timeout: 20_000 },
    );
    await action();
    const saved = await response;
    expect(saved.ok()).toBeTruthy();
    const body = (await saved.json()) as CloudEnvelope<CanvasItem>;
    expect(body.code, body.message).toBe(0);
    await waitSaved(page);
}

async function createTextNode(page: Page, expectedCount: number) {
    await page.locator('[data-canvas-action="create:text"]').click();
    await expect(page.locator("[data-node-id]")).toHaveCount(expectedCount, { timeout: 10_000 });
}

async function renameCanvas(page: Page, title: string, expected = title) {
    await page.getByTitle("双击修改画布名称").dblclick();
    const input = page.getByLabel("画布名称");
    await expect(input).toBeVisible();
    await input.fill(title);
    await input.press("Enter");
    await expect(page.getByTitle("双击修改画布名称")).toHaveText(expected);
    await waitSaved(page);
}

async function mockCanvasPage(page: Page, options: { canvasId: string; title: string; isOwner: boolean; post: (route: Route) => Promise<void> | void }) {
    await routeProjectAndList(page, options.canvasId, options.title, options.isOwner, blankDocument(options.title));
    await page.route("**/drama_forge/v1/canvases*", async (route) => {
        if (route.request().method() === "GET") return routeList(route, options.canvasId, options.title, options.isOwner);
        await options.post(route);
    });
}

async function routeProjectAndList(page: Page, canvasId: string, title: string, isOwner: boolean, document: object = textNodeDocument(title)) {
    // 模拟页面不注入真实登录态；网关请求也要给出可用清单，避免启动阶段被 401 带回登录页。
    await page.route("**/general/v1/api/models", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, msg: "success", data: { models: [{ id: "mock-text", name: "e2e-mock-model", capability: "text" }] } }) }));
    await page.route("**/drama_forge/v1/canvas/health*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { groupId: 3, groupName: "e2e 测试组", balance: 0 } }) }));
    await page.route("**/drama_forge/v1/projects/61", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { id: Number(projectId), projectKind: 2 } }) }));
    await page.route(mockCanvasUrl, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(document) }));
}

async function routeList(route: Route, canvasId: string, title: string, isOwner: boolean) {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { total: 1, page: 1, pageSize: 200, list: [{ canvasId, projectId: Number(projectId), title, jsonUrl: mockCanvasUrl, isOwner }] } }) });
}

test("新建画布保存后刷新仍回到同一画布", async ({ page, context }) => {
    await useCloudLogin(context);
    await useE2eIds(page, String(Date.now()));
    let canvasId = "";
    let fileIds: (number | undefined)[] = [];
    try {
        await page.goto(await withContext(page));
        await waitForCanvasPage(page);
        await expect(page.getByText("未保存", { exact: true })).toBeVisible();
        expect(new URL(page.url()).searchParams.has("canvasId"), "首次保存前不应写回 canvasId").toBe(false);
        await waitSaveResponse(page, () => createTextNode(page, 1));
        canvasId = new URL(page.url()).searchParams.get("canvasId") ?? "";
        expect(canvasId.startsWith("e2e-"), `新建画布未生成 e2e- 前缀：${canvasId}`).toBeTruthy();
        console.log(`[cloud-canvas-store] canvasId=${canvasId}`);
        const item = await canvasItem(context, canvasId);
        expect(item, `项目 61 中找不到新建画布 ${canvasId}`).not.toBeNull();
        fileIds = [item?.jsonFileId];
        const document = await canvasDocument(context, item!.jsonUrl!);
        expect(document.nodes).toHaveLength(1);
        await page.reload();
        await expect(page.locator("[data-node-id]")).toHaveCount(1, { timeout: 20_000 });
        expect(new URL(page.url()).searchParams.get("canvasId")).toBe(canvasId);
    } finally {
        if (canvasId) await deleteCanvas(context, canvasId, fileIds);
    }
});

test("嵌入项目管理工作台时首次保存同步外层地址栏", async ({ page, context }) => {
    await useCloudLogin(context);
    await withContext(page);
    await useE2eIds(page, String(Date.now()));
    await page.route("**/e2e-host*", (route) => route.fulfill({
        status: 200,
        contentType: "text/html",
        body: '<!doctype html><html><body style="margin:0"><iframe id="canvas-frame" src="/canvas" style="width:100%;height:100vh;border:0"></iframe><script>const canvasId=new URLSearchParams(location.search).get("canvasId");if(canvasId)document.getElementById("canvas-frame").src="/canvas?canvasId="+encodeURIComponent(canvasId);</script></body></html>',
    }));
    let canvasId = "";
    let fileIds: (number | undefined)[] = [];
    try {
        await page.goto("https://ucgc.le.com/e2e-host?mode=new");
        const canvas = page.frameLocator("#canvas-frame");
        await expect(canvas.getByTitle(/双击修改画布名称|他人画布，仅可查看/)).toBeVisible({ timeout: 20_000 });
        await expect(canvas.getByText("未保存", { exact: true })).toBeVisible();
        expect(new URL(page.url()).searchParams.has("canvasId"), "首次保存前外层地址栏不应写回 canvasId").toBe(false);
        const response = page.waitForResponse(
            (request) => request.request().method() === "POST" && request.url().includes("/drama_forge/v1/canvases"),
            { timeout: 20_000 },
        );
        await canvas.locator('[data-canvas-action="create:text"]').click();
        const saved = await response;
        expect(saved.ok()).toBeTruthy();
        const body = (await saved.json()) as CloudEnvelope<CanvasItem>;
        expect(body.code, body.message).toBe(0);
        canvasId = body.data.canvasId ?? "";
        expect(canvasId.startsWith("e2e-"), `新建画布未生成 e2e- 前缀：${canvasId}`).toBeTruthy();
        await expect(canvas.getByText("已保存", { exact: true })).toBeVisible({ timeout: 20_000 });
        await expect.poll(() => new URL(page.url()).searchParams.get("canvasId")).toBe(canvasId);
        expect(new URL(page.url()).pathname).toBe("/e2e-host");
        expect(new URL(page.url()).searchParams.get("mode")).toBe("new");
        const frame = page.frames().find((item) => item !== page.mainFrame() && item.url().includes("/canvas"));
        expect(frame, "应存在画布 iframe").toBeTruthy();
        expect(new URL(frame!.url()).searchParams.get("canvasId")).toBe(canvasId);
        const item = await canvasItem(context, canvasId);
        expect(item, `项目 61 中找不到新建画布 ${canvasId}`).not.toBeNull();
        fileIds = [item?.jsonFileId];
        await page.reload();
        await expect(canvas.locator("[data-node-id]")).toHaveCount(1, { timeout: 20_000 });
        expect(new URL(page.url()).searchParams.get("canvasId")).toBe(canvasId);
    } finally {
        if (canvasId) await deleteCanvas(context, canvasId, fileIds);
    }
});

test("已有画布保存更新同一条记录", async ({ page, context }) => {
    await useCloudLogin(context);
    const canvasId = `e2e-save-${Date.now()}`;
    const seed = await seedCanvas(context, canvasId, "e2e-save-已存在");
    let latestFileId: number | undefined;
    try {
        await page.goto(await withContext(page, canvasId));
        await waitForCanvasPage(page);
        await waitSaveResponse(page, () => createTextNode(page, 1));
        const first = await canvasItem(context, canvasId);
        expect(first?.id, "保存后应仍指向同一条远端记录").toBe(seed.id);
        // 后端已改为固定对象键覆盖写：同一画布复用同一条 JSON 记录。
        expect(first?.jsonFileId, "保存应复用同一份 JSON 文件").toBe(seed.jsonFileId);
        const longTitle = "x".repeat(300);
        await renameCanvas(page, longTitle, "x".repeat(255));
        const item = await canvasItem(context, canvasId);
        expect(item?.id).toBe(seed.id);
        expect(item?.title?.length, "标题应被截断到后端上限 255").toBe(255);
        latestFileId = item?.jsonFileId;
        const document = await canvasDocument(context, item!.jsonUrl!);
        expect(document.nodes).toHaveLength(1);
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId, latestFileId]);
    }
});

test("连续编辑合并为一次上传", async ({ page, context }) => {
    await useCloudLogin(context);
    const canvasId = `e2e-save-${Date.now()}`;
    const seed = await seedCanvas(context, canvasId, "e2e-save-节奏");
    const posts: string[] = [];
    page.on("request", (request) => {
        if (request.method() === "POST" && request.url().includes("/drama_forge/v1/canvases")) posts.push(request.url());
    });
    let latestFileId: number | undefined;
    try {
        await page.goto(await withContext(page, canvasId));
        await waitForCanvasPage(page);
        await waitSaveResponse(page, async () => {
            await createTextNode(page, 1);
            await page.keyboard.press("Escape");
            await createTextNode(page, 2);
        });
        expect(posts, "2 秒内的连续修改应合并为一次上传").toHaveLength(1);
        const item = await canvasItem(context, canvasId);
        latestFileId = item?.jsonFileId;
        const document = await canvasDocument(context, item!.jsonUrl!);
        expect(document.nodes).toHaveLength(2);
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId, latestFileId]);
    }
});

test("页面隐藏时立即触发保存", async ({ page, context }) => {
    await useCloudLogin(context);
    const canvasId = `e2e-save-${Date.now()}`;
    const seed = await seedCanvas(context, canvasId, "e2e-save-页面隐藏");
    let latestFileId: number | undefined;
    try {
        await page.goto(await withContext(page, canvasId));
        await waitForCanvasPage(page);
        await waitSaveResponse(page, async () => {
            await createTextNode(page, 1);
            // 不改浏览器窗口本身，只模拟页面进入隐藏态，验证既有 visibilitychange flush。
            await page.evaluate(() => {
                Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
                document.dispatchEvent(new Event("visibilitychange"));
            });
        });
        const item = await canvasItem(context, canvasId);
        latestFileId = item?.jsonFileId;
        const document = await canvasDocument(context, item!.jsonUrl!);
        expect(document.nodes).toHaveLength(1);
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId, latestFileId]);
    }
});

test("持续编辑时最长 15 秒保底保存一次", async ({ page, context }) => {
    await useCloudLogin(context);
    const canvasId = `e2e-save-${Date.now()}`;
    const seed = await seedCanvas(context, canvasId, "e2e-save-长时间编辑");
    const savedFileIds = new Set<number>();
    const pendingBodies: Promise<void>[] = [];
    page.on("response", (response) => {
        if (response.request().method() !== "POST" || !response.url().includes("/drama_forge/v1/canvases") || !response.ok()) return;
        pendingBodies.push(response.json().then((body: CloudEnvelope<CanvasItem>) => {
            if (typeof body.data?.jsonFileId === "number") savedFileIds.add(body.data.jsonFileId);
        }).catch(() => undefined));
    });
    let latestFileId: number | undefined;
    try {
        await page.goto(await withContext(page, canvasId));
        await waitForCanvasPage(page);
        // 间隔小于 2 秒空闲，防抖不会触发；只能靠 15 秒上限落一次保存。
        for (let count = 1; count <= 10; count += 1) {
            await createTextNode(page, count);
            await page.keyboard.press("Escape");
            if (count < 10) await page.waitForTimeout(1500);
        }
        await waitSaved(page);
        await Promise.all(pendingBodies);
        expect(savedFileIds.size, "持续编辑超过 15 秒应至少保存一次").toBeGreaterThanOrEqual(1);
        const item = await canvasItem(context, canvasId);
        latestFileId = item?.jsonFileId;
        const document = await canvasDocument(context, item!.jsonUrl!);
        expect(document.nodes).toHaveLength(10);
        expect(item?.title).toBe("e2e-save-长时间编辑");
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId, ...savedFileIds, latestFileId]);
    }
});

test("多窗口保存以最后一次成功写入为准", async ({ page, context }) => {
    await useCloudLogin(context);
    const canvasId = `e2e-save-${Date.now()}`;
    const seed = await seedCanvas(context, canvasId, "e2e-save-窗口初始");
    const second = await context.newPage();
    let latestFileId: number | undefined;
    let firstWindowFileId: number | undefined;
    try {
        await Promise.all([
            page.goto(await withContext(page, canvasId)),
            second.goto(await withContext(second, canvasId)),
        ]);
        await waitForCanvasPage(page);
        await waitForCanvasPage(second);
        await renameCanvas(page, "e2e-save-窗口A");
        firstWindowFileId = (await canvasItem(context, canvasId))?.jsonFileId;
        await renameCanvas(second, "e2e-save-窗口B");
        const item = await canvasItem(context, canvasId);
        expect(item?.title).toBe("e2e-save-窗口B");
        latestFileId = item?.jsonFileId;
        await page.reload();
        await expect(page.getByTitle("双击修改画布名称")).toHaveText("e2e-save-窗口B");
    } finally {
        await second.close();
        await deleteCanvas(context, canvasId, [seed.jsonFileId, firstWindowFileId, latestFileId]);
    }
});

test.describe("保存失败提示", () => {
    test("网络失败时保留修改并可重试", async ({ page }) => {
        await mockCanvasPage(page, { canvasId: "e2e-mock-network", title: "失败提示", isOwner: true, post: (route) => route.abort("failed") });
        await page.goto(await withContext(page, "e2e-mock-network"));
        await waitForCanvasPage(page);
        await createTextNode(page, 1);
        await expect(page.getByText("云端保存失败，请稍后重试。")).toBeVisible({ timeout: 20_000 });
        await expect(page.getByRole("button", { name: "重试保存" })).toBeVisible();
    });

    test("无权限保存时停留在页面并提示", async ({ page }) => {
        await mockCanvasPage(page, {
            canvasId: "e2e-mock-forbidden", title: "无权限", isOwner: true,
            post: (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 40102, message: "账号没有小组 3 的权限", data: null }) }),
        });
        await page.goto(await withContext(page, "e2e-mock-forbidden"));
        await waitForCanvasPage(page);
        await createTextNode(page, 1);
        await expect(page.getByText("当前账号没有该项目的权限，无法保存修改。")).toBeVisible({ timeout: 20_000 });
        await expect(page).toHaveURL(/\/canvas\/61/);
        await expect(page.getByRole("button", { name: "重试保存" })).toHaveCount(0);
    });

    test("非创建者保存提示只有创建者可修改", async ({ page }) => {
        await mockCanvasPage(page, {
            canvasId: "e2e-mock-not-owner", title: "非创建者", isOwner: true,
            post: (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 40046, message: "无权修改该画布", data: null }) }),
        });
        await page.goto(await withContext(page, "e2e-mock-not-owner"));
        await waitForCanvasPage(page);
        await createTextNode(page, 1);
        await expect(page.getByText("只有画布创建者可以保存修改。")).toBeVisible({ timeout: 20_000 });
    });

    test("未登录保存时跳转登录页", async ({ page }) => {
        await mockCanvasPage(page, {
            canvasId: "e2e-mock-unauthorized", title: "未登录", isOwner: true,
            post: (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 40101, message: "账号未登录", data: null }) }),
        });
        await page.route("https://ucgc.le.com/", (route) => route.fulfill({ status: 200, body: "login" }));
        await page.goto(await withContext(page, "e2e-mock-unauthorized"));
        await waitForCanvasPage(page);
        await createTextNode(page, 1);
        await page.waitForURL(/^https:\/\/ucgc\.le\.com\/?$/, { timeout: 20_000 });
    });
});

test("非创建者打开画布为只读，面板不可编辑且无提交按钮", async ({ page }) => {
    const canvasId = `e2e-readonly-${Date.now()}`;
    const posts: string[] = [];
    page.on("request", (request) => {
        if (request.method() === "POST" && request.url().includes("/drama_forge/v1/canvases")) posts.push(request.url());
    });
    await routeProjectAndList(page, canvasId, "只读画布", false);
    await page.route("**/drama_forge/v1/canvases*", (route) => {
        if (route.request().method() === "GET") return routeList(route, canvasId, "只读画布", false);
        return route.fallback();
    });

    await page.goto(await withContext(page, canvasId));
    await expect(page.getByText("他人画布，仅可查看", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("仅可查看", { exact: true })).toBeVisible();
    await expect(page.locator("[data-canvas-bottom-toolbar]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /重试保存|另存为新画布/ })).toHaveCount(0);
    const node = page.locator('[data-node-id="node-readonly"]');
    await expect(node).toBeVisible();
    await node.click();
    const panel = page.locator('[data-node-panel="node-readonly"]');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole("textbox")).toHaveAttribute("aria-readonly", "true");
    await expect(panel.getByRole("button", { name: "生成" })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: /提示词库|放大编辑/ })).toHaveCount(2);
    const box = await node.boundingBox();
    if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 6 });
        await page.mouse.up();
    }
    expect(posts, "只读查看不应发起保存").toHaveLength(0);
    await expect(page).toHaveURL(new RegExp(`canvasId=${canvasId}`));
});

test("测试项目没有残留的 e2e 画布", async ({ context }) => {
    test.setTimeout(180_000);
    await useCloudLogin(context);
    // `fullyParallel` 下其它文件可能仍在创建/清理画布，这里轮询等待它们收尾，避免竞态误报。
    await expect.poll(async () => (await listCanvases(context)).filter((item) => item.canvasId.startsWith("e2e-")).map((item) => item.canvasId), { timeout: 120_000, intervals: [3000] },).toEqual([]);
});
