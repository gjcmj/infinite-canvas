import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

/**
 * 云端媒体上传与读取的真实链路用例。
 * 只写 group_id=3 / project_id=61；上传文件名与画布标识统一 e2e- 前缀，
 * 每个写用例结束删除画布、JSON 文件与上传的媒体文件，清理失败直接断言失败。
 */
test.describe.configure({ mode: "serial" });

const groupId = "3";
const projectId = "61";
const cloudOrigin = "https://ucgc.le.com";
const cloudProxy = "http://127.0.0.1:8899";
const cloudBase = `${cloudOrigin}/drama_forge/v1`;
const token = process.env.CLOUD_SSO_TK;
const mockCanvasUrl = "https://mock-canvas.invalid/media-canvas.json";
const imageBytes = readFileSync(fileURLToPath(new URL("../assets/packycode.png", import.meta.url)));

type CanvasItem = { id?: number; canvasId: string; title?: string; jsonUrl?: string; jsonFileId?: number; isOwner?: boolean };
type CloudEnvelope<T> = { code: number; message?: string; data: T };
type UploadedFile = { id?: number; storagePath?: string };
type CanvasNode = { id: string; type: string; title: string; position: { x: number; y: number }; width: number; height: number; metadata?: { storageKey?: string; content?: string } };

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
    return canvasId ? `/canvas?canvasId=${encodeURIComponent(canvasId)}` : "/canvas";
}

/** 新建画布与媒体文件名统一 e2e- 前缀：测试会话固定随机源，不进入产品代码。 */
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
            for (let index = 0; index < size; index += 1) view[index] = alphabet.indexOf(target[size - 1 - index]);
            return array;
        };
        Object.defineProperty(crypto, "getRandomValues", { configurable: true, value: rewrite });
    }, seed);
}

function documentWithNode(node: CanvasNode, title: string) {
    const now = new Date().toISOString();
    return { schemaVersion: 1, id: String(projectId), title, nodes: [node], connections: [], createdAt: now, updatedAt: now };
}

function blankDocument(title: string) {
    const now = new Date().toISOString();
    return { schemaVersion: 1, id: String(projectId), title, nodes: [], connections: [], createdAt: now, updatedAt: now };
}

async function seedCanvas(context: BrowserContext, canvasId: string, document: object, title: string) {
    const response = await context.request.post(`${cloudBase}/canvases`, {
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

/** 用真实接口上传一张 e2e- 前缀图片，返回对象键与文件 id 供换链/只读用例复用。 */
async function uploadImage(context: BrowserContext, name: string) {
    const response = await context.request.post(`${cloudBase}/files/upload`, {
        multipart: {
            file: { name, mimeType: "image/png", buffer: imageBytes },
            cos_stored: "1",
            group_id: groupId,
        },
    });
    expect(response.ok()).toBeTruthy();
    const body = (await response.json()) as CloudEnvelope<UploadedFile>;
    expect(body.code, body.message).toBe(0);
    expect(body.data.storagePath, "上传应返回对象键").toBeTruthy();
    expect(body.data.storagePath!.startsWith("LLM/generate_store/")).toBeTruthy();
    return { id: body.data.id, storageKey: body.data.storagePath! };
}

async function listCanvases(context: BrowserContext) {
    const response = await context.request.get(`${cloudBase}/canvases?project_id=${projectId}&page=1&pageSize=200`);
    expect(response.ok()).toBeTruthy();
    const body = (await response.json()) as CloudEnvelope<{ list?: CanvasItem[] }>;
    expect(body.code, body.message).toBe(0);
    return body.data.list ?? [];
}

async function canvasItem(context: BrowserContext, canvasId: string) {
    return (await listCanvases(context)).find((item) => item.canvasId === canvasId) ?? null;
}

async function canvasDocument(context: BrowserContext, jsonUrl: string) {
    const response = await context.request.get(jsonUrl);
    expect(response.ok()).toBeTruthy();
    return (await response.json()) as { title?: string; nodes?: { id?: string; type?: string; metadata?: { storageKey?: string; content?: string } }[]; connections?: unknown[] };
}

async function deleteFile(context: BrowserContext, fileId: number | undefined) {
    if (fileId === undefined) return;
    const response = await context.request.delete(`${cloudBase}/files/${fileId}`);
    const body = response.ok() ? ((await response.json()) as CloudEnvelope<null>) : null;
    expect(body?.code, `清理媒体文件 ${fileId} 失败：${body?.message ?? `HTTP ${response.status()}`}`).toBe(0);
}

async function deleteCanvas(context: BrowserContext, canvasId: string, jsonFileIds: (number | undefined)[]) {
    const response = await context.request.delete(`${cloudBase}/canvases/${encodeURIComponent(canvasId)}?project_id=${projectId}`);
    const body = response.ok() ? ((await response.json()) as CloudEnvelope<null>) : null;
    expect(body?.code, `清理画布 ${canvasId} 失败：${body?.message ?? `HTTP ${response.status()}`}`).toBe(0);
    for (const fileId of [...new Set(jsonFileIds)]) await deleteFile(context, fileId);
}

async function waitForCanvasPage(page: Page) {
    await expect(page.getByTitle(/双击修改画布名称|他人画布，仅可查看/)).toBeVisible({ timeout: 20_000 });
}

async function waitSaved(page: Page) {
    await expect(page.getByText("已保存", { exact: true })).toBeVisible({ timeout: 20_000 });
}

async function importImage(page: Page, name: string) {
    const uploaded = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/drama_forge/v1/files/upload"), { timeout: 30_000 });
    const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page.locator('[data-canvas-action="builtin:upload"]').click(),
    ]);
    await chooser.setFiles({ name, mimeType: "image/png", buffer: imageBytes });
    const response = await uploaded;
    expect(response.ok()).toBeTruthy();
    const body = (await response.json()) as CloudEnvelope<UploadedFile>;
    expect(body.code, body.message).toBe(0);
    return { fileId: body.data.id, storageKey: body.data.storagePath! };
}

async function createTextNode(page: Page, expectedCount: number) {
    await page.locator('[data-canvas-action="create:text"]').click();
    await expect(page.locator("[data-node-id]")).toHaveCount(expectedCount, { timeout: 10_000 });
}

test("导入图片以对象键保存并在新环境可读", async ({ page, context, browser }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    await useE2eIds(page, String(Date.now()));
    const fresh = await browser.newContext({ baseURL: cloudOrigin, ignoreHTTPSErrors: true, proxy: { server: cloudProxy } });
    let canvasId = "";
    let fileId: number | undefined;
    let storageKey = "";
    let jsonFileIds: (number | undefined)[] = [];
    try {
        await page.goto(canvasPath());
        await waitForCanvasPage(page);
        const uploaded = await importImage(page, `e2e-media-${Date.now()}.png`);
        fileId = uploaded.fileId;
        storageKey = uploaded.storageKey;
        expect(storageKey.startsWith("LLM/generate_store/"), `媒体应保存到长期存储：${storageKey}`).toBeTruthy();
        await expect(page.locator("[data-node-id] img").first()).toBeVisible({ timeout: 20_000 });
        await waitSaved(page);
        canvasId = new URL(page.url()).searchParams.get("canvasId") ?? "";
        expect(canvasId.startsWith("e2e-"), `新建画布未生成 e2e- 前缀：${canvasId}`).toBeTruthy();
        console.log(`[cloud-media-files] canvasId=${canvasId} objectKey=${storageKey}`);
        const item = await canvasItem(context, canvasId);
        expect(item, `项目 61 中找不到新建画布 ${canvasId}`).not.toBeNull();
        jsonFileIds = [item?.jsonFileId];
        const document = await canvasDocument(context, item!.jsonUrl!);
        const nodes = document.nodes ?? [];
        expect(nodes, "画布应包含导入的图片节点").toHaveLength(1);
        expect(nodes[0]?.metadata?.storageKey, "画布只保存后端对象键").toBe(storageKey);
        expect(nodes[0]?.metadata?.content ?? "", "画布不应保存临时地址").toBe("");
        const raw = JSON.stringify(document);
        expect(raw).not.toContain("q-signature");
        expect(raw).not.toContain("blob:");

        await useCloudLogin(fresh);
        const freshPage = await fresh.newPage();
        await useCloudIds(freshPage);
        const signs: string[] = [];
        freshPage.on("request", (request) => {
            if (request.method() === "POST" && request.url().includes("/drama_forge/v1/files/urls")) signs.push(request.postData() ?? "");
        });
        await freshPage.goto(canvasPath(canvasId));
        await waitForCanvasPage(freshPage);
        await expect(freshPage.locator("[data-node-id] img").first()).toBeVisible({ timeout: 30_000 });
        expect(signs.some((body) => body.includes(storageKey)), "空缓存环境应按对象键换链").toBeTruthy();
        console.log(`[cloud-media-files] 空缓存换链请求=${signs.length}`);

        signs.length = 0;
        await freshPage.reload();
        await expect(freshPage.locator("[data-node-id] img").first()).toBeVisible({ timeout: 20_000 });
        await freshPage.waitForTimeout(500);
        expect(signs.filter((body) => body.includes(storageKey)), "缓存命中后不应重复换链").toHaveLength(0);
        console.log(`[cloud-media-files] 缓存命中后换链请求=${signs.length}`);
    } finally {
        await fresh.close();
        if (canvasId) await deleteCanvas(context, canvasId, jsonFileIds);
        await deleteFile(context, fileId);
    }
});

test("上传失败不产生媒体节点且画布仍可保存", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = `e2e-media-fail-${Date.now()}`;
    const seed = await seedCanvas(context, canvasId, blankDocument("e2e-media-上传失败"), "e2e-media-上传失败");
    let latestFileId: number | undefined;
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await page.route("**/drama_forge/v1/files/upload*", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: 50000, message: "上传失败", data: null }) }));
        const [chooser] = await Promise.all([
            page.waitForEvent("filechooser"),
            page.locator('[data-canvas-action="builtin:upload"]').click(),
        ]);
        await chooser.setFiles({ name: `e2e-media-fail-${Date.now()}.png`, mimeType: "image/png", buffer: imageBytes });
        await expect(page.getByText("媒体上传失败，请检查网络后重试。")).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]")).toHaveCount(0);
        await page.unroute("**/drama_forge/v1/files/upload*");
        const saved = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/drama_forge/v1/canvases"), { timeout: 20_000 });
        await createTextNode(page, 1);
        const response = await saved;
        expect(response.ok()).toBeTruthy();
        await waitSaved(page);
        const item = await canvasItem(context, canvasId);
        latestFileId = item?.jsonFileId;
        const document = await canvasDocument(context, item!.jsonUrl!);
        expect(document.nodes ?? []).toHaveLength(1);
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId, latestFileId]);
    }
});

test("换链失败提示后重新打开可恢复", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const uploaded = await uploadImage(context, `e2e-media-read-${Date.now()}.png`);
    const canvasId = `e2e-media-read-${Date.now()}`;
    const node: CanvasNode = { id: "media-image", type: "image", title: "e2e 媒体", position: { x: 100, y: 100 }, width: 640, height: 256, metadata: { storageKey: uploaded.storageKey, content: "" } };
    const seed = await seedCanvas(context, canvasId, documentWithNode(node, "e2e-media-读取失败"), "e2e-media-读取失败");
    let latestFileId: number | undefined;
    try {
        await page.route("**/drama_forge/v1/files/urls*", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: 50000, message: "换链失败", data: null }) }));
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await expect(page.locator("[data-node-id]")).toHaveCount(1, { timeout: 20_000 });
        await expect(page.getByText("媒体暂时无法读取，请重试。")).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]"), "读取失败不应删除节点").toHaveCount(1);
        await page.unroute("**/drama_forge/v1/files/urls*");
        await page.reload();
        await waitForCanvasPage(page);
        await expect(page.locator("[data-node-id] img").first()).toBeVisible({ timeout: 30_000 });
        const item = await canvasItem(context, canvasId);
        latestFileId = item?.jsonFileId;
        const document = await canvasDocument(context, item!.jsonUrl!);
        expect(document.nodes?.[0]?.metadata?.storageKey).toBe(uploaded.storageKey);
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId, latestFileId]);
        await deleteFile(context, uploaded.id);
    }
});

test("只读画布可读取媒体且不产生上传", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const uploaded = await uploadImage(context, `e2e-media-ro-${Date.now()}.png`);
    const canvasId = `e2e-media-ro-${Date.now()}`;
    const node: CanvasNode = { id: "media-ro", type: "image", title: "只读媒体", position: { x: 100, y: 100 }, width: 640, height: 256, metadata: { storageKey: uploaded.storageKey, content: "" } };
    const document = documentWithNode(node, "e2e-media-只读");
    const uploads: string[] = [];
    const saves: string[] = [];
    page.on("request", (request) => {
        if (request.method() !== "POST") return;
        if (request.url().includes("/drama_forge/v1/files/upload")) uploads.push(request.url());
        if (request.url().includes("/drama_forge/v1/canvases")) saves.push(request.url());
    });
    try {
        await page.route("**/drama_forge/v1/projects/61", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { id: Number(projectId), projectKind: 2 } }) }));
        await page.route("**/drama_forge/v1/canvases*", (route) => {
            if (route.request().method() !== "GET") return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: null }) });
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { total: 1, page: 1, pageSize: 200, list: [{ canvasId, projectId: Number(projectId), title: "e2e-media-只读", jsonUrl: mockCanvasUrl, isOwner: false }] } }) });
        });
        await page.route(mockCanvasUrl, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(document) }));
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await expect(page.getByTitle("他人画布，仅可查看")).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id] img").first()).toBeVisible({ timeout: 30_000 });
        expect(uploads, "只读查看不应上传媒体").toHaveLength(0);
        expect(saves, "只读查看不应保存画布").toHaveLength(0);
    } finally {
        await deleteFile(context, uploaded.id);
    }
});

test("多文件导入并发受限并显示上传提示", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    await useE2eIds(page, String(Date.now()));
    const fileIds: number[] = [];
    const uploads: Promise<void>[] = [];
    let active = 0;
    let maxActive = 0;
    const isUpload = (method: string, url: string) => method === "POST" && url.includes("/drama_forge/v1/files/upload");
    page.on("request", (request) => {
        if (!isUpload(request.method(), request.url())) return;
        active += 1;
        maxActive = Math.max(maxActive, active);
    });
    page.on("requestfinished", (request) => { if (isUpload(request.method(), request.url())) active -= 1; });
    page.on("requestfailed", (request) => { if (isUpload(request.method(), request.url())) active -= 1; });
    page.on("response", (response) => {
        if (!isUpload(response.request().method(), response.url()) || !response.ok()) return;
        uploads.push(response.json().then((body: CloudEnvelope<UploadedFile>) => {
            if (typeof body.data?.id === "number") fileIds.push(body.data.id);
        }).catch(() => undefined));
    });
    let canvasId = "";
    let jsonFileId: number | undefined;
    try {
        await page.goto(canvasPath());
        await waitForCanvasPage(page);
        // 放慢真实上传请求，让「上传中」提示与并发上限可被观察；仍由真实后端处理。
        await page.route("**/drama_forge/v1/files/upload*", async (route) => {
            await new Promise((resolve) => setTimeout(resolve, 400));
            await route.continue();
        });
        const [chooser] = await Promise.all([
            page.waitForEvent("filechooser"),
            page.locator('[data-canvas-action="builtin:upload"]').click(),
        ]);
        const batch = Array.from({ length: 4 }, (_, index) => ({ name: `e2e-media-multi-${Date.now()}-${index}.png`, mimeType: "image/png", buffer: imageBytes }));
        await chooser.setFiles(batch);
        await expect(page.getByText("正在上传媒体…")).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]")).toHaveCount(4, { timeout: 30_000 });
        await waitSaved(page);
        expect(maxActive, "上传并发不应超过 3").toBeLessThanOrEqual(3);
        await Promise.all(uploads);
        expect(fileIds, "应记录 4 个上传文件").toHaveLength(4);
        canvasId = new URL(page.url()).searchParams.get("canvasId") ?? "";
        const item = await canvasItem(context, canvasId);
        expect(item).not.toBeNull();
        jsonFileId = item?.jsonFileId;
        const document = await canvasDocument(context, item!.jsonUrl!);
        const nodes = document.nodes ?? [];
        expect(nodes).toHaveLength(4);
        for (const node of nodes) expect(node.metadata?.storageKey?.startsWith("LLM/generate_store/"), `节点应只含对象键：${node.metadata?.storageKey}`).toBeTruthy();
    } finally {
        if (canvasId) await deleteCanvas(context, canvasId, [jsonFileId]);
        for (const id of [...new Set(fileIds)]) await deleteFile(context, id);
    }
});

test("上传无权限时提示且不跳转登录页", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = `e2e-media-forbid-${Date.now()}`;
    const seed = await seedCanvas(context, canvasId, blankDocument("e2e-media-无权限"), "e2e-media-无权限");
    try {
        await page.route("**/drama_forge/v1/files/upload*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 40102, message: "权限不足", data: null }) }));
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        const [chooser] = await Promise.all([
            page.waitForEvent("filechooser"),
            page.locator('[data-canvas-action="builtin:upload"]').click(),
        ]);
        await chooser.setFiles({ name: `e2e-media-forbid-${Date.now()}.png`, mimeType: "image/png", buffer: imageBytes });
        await expect(page.getByText("当前账号没有该团队的媒体权限。")).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]")).toHaveCount(0);
        expect(new URL(page.url()).host, "无权限不应跳转登录页").toBe("ucgc.le.com");
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId]);
    }
});

test("换链无权限时提示且保留节点", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const uploaded = await uploadImage(context, `e2e-media-forbid-read-${Date.now()}.png`);
    const canvasId = `e2e-media-forbid-read-${Date.now()}`;
    const node: CanvasNode = { id: "media-forbid", type: "image", title: "无权限媒体", position: { x: 100, y: 100 }, width: 640, height: 256, metadata: { storageKey: uploaded.storageKey, content: "" } };
    const seed = await seedCanvas(context, canvasId, documentWithNode(node, "e2e-media-换链无权限"), "e2e-media-换链无权限");
    try {
        await page.route("**/drama_forge/v1/files/urls*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 40102, message: "权限不足", data: null }) }));
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await expect(page.locator("[data-node-id]")).toHaveCount(1, { timeout: 20_000 });
        await expect(page.getByText("当前账号没有该团队的媒体权限。")).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]"), "无权限读取不应删除节点").toHaveCount(1);
        expect(new URL(page.url()).host, "无权限不应跳转登录页").toBe("ucgc.le.com");
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId]);
        await deleteFile(context, uploaded.id);
    }
});

async function readCachedImage(page: Page, key: string) {
    return page.evaluate(async (key) => {
        return await new Promise<{ size: number; type: string } | null>((resolve, reject) => {
            const request = indexedDB.open("infinite-canvas-v1");
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains("image_files")) { db.close(); resolve(null); return; }
                const get = db.transaction("image_files", "readonly").objectStore("image_files").get(key);
                get.onerror = () => reject(get.error);
                get.onsuccess = () => {
                    const value = get.result as Blob | undefined;
                    db.close();
                    resolve(value instanceof Blob ? { size: value.size, type: value.type } : null);
                };
            };
        });
    }, key);
}

test("缓存参与存储统计并在删除画布后保留", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const uploaded = await uploadImage(context, `e2e-media-cache-${Date.now()}.png`);
    const canvasId = `e2e-media-cache-${Date.now()}`;
    const node: CanvasNode = { id: "media-cache", type: "image", title: "缓存媒体", position: { x: 100, y: 100 }, width: 640, height: 256, metadata: { storageKey: uploaded.storageKey, content: "" } };
    const seed = await seedCanvas(context, canvasId, documentWithNode(node, "e2e-media-缓存统计"), "e2e-media-缓存统计");
    const inspectionRuntime = fileURLToPath(new URL("../packages/workbench/src/services/storage-inspection/runtime.ts", import.meta.url));
    let canvasDeleted = false;
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await expect(page.locator("[data-node-id] img").first()).toBeVisible({ timeout: 30_000 });
        await expect.poll(async () => (await readCachedImage(page, uploaded.storageKey!))?.size ?? 0, { timeout: 20_000, intervals: [500] }).toBeGreaterThan(0);
        const cached = await readCachedImage(page, uploaded.storageKey!);
        expect(cached?.type).toBe("image/png");
        // 直接调用浏览器存储统计适配器，确认缓存计入「图片文件」分类。
        const usage = await page.evaluate(async (runtimePath) => {
            const module = await import("/@fs" + runtimePath) as { storageInspection?: { usage(): Promise<{ scope: string; categories: { id: string; bytes: number }[] }> } };
            return module.storageInspection ? module.storageInspection.usage() : null;
        }, inspectionRuntime);
        expect(usage, "应能读取浏览器存储统计").not.toBeNull();
        const images = usage!.categories.find((category) => category.id === "images");
        expect(images?.bytes ?? 0, "缓存应计入图片文件存储占用").toBeGreaterThanOrEqual(cached!.size);
        await deleteCanvas(context, canvasId, [seed.jsonFileId]);
        canvasDeleted = true;
        const retained = await readCachedImage(page, uploaded.storageKey!);
        expect(retained?.size, "删除画布不应清理本机缓存").toBe(cached!.size);
    } finally {
        if (!canvasDeleted) await deleteCanvas(context, canvasId, [seed.jsonFileId]);
        await deleteFile(context, uploaded.id);
    }
});

test("换链地址过期后重新申请地址", async ({ page, context }) => {
    test.setTimeout(60_000);
    await useCloudLogin(context);
    await useCloudIds(page);
    const fileName = `e2e-media-ttl-${Date.now()}.png`;
    const uploaded = await uploadImage(context, fileName);
    const canvasId = `e2e-media-ttl-${Date.now()}`;
    const node: CanvasNode = { id: "media-ttl", type: "image", title: "换链过期", position: { x: 100, y: 100 }, width: 640, height: 256, metadata: { storageKey: uploaded.storageKey, content: "" } };
    const seed = await seedCanvas(context, canvasId, documentWithNode(node, "e2e-media-换链过期"), "e2e-media-换链过期");
    const signBodies: string[] = [];
    await page.route("**/drama_forge/v1/files/urls*", async (route) => {
        signBodies.push(route.request().postData() ?? "");
        const response = await route.fetch();
        const payload = (await response.json()) as { data?: { expiresInSeconds?: number } };
        if (payload.data) payload.data.expiresInSeconds = 31;
        await route.fulfill({ response, body: JSON.stringify(payload) });
    });
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await expect(page.locator("[data-node-id] img").first()).toBeVisible({ timeout: 30_000 });
        expect(signBodies, "首次读取应换链一次").toHaveLength(1);
        // 有效期为 31 秒，客户端提前 30 秒视为过期：等 1 秒多点后再读取就必须重新换链。
        await page.waitForTimeout(2500);
        await page.evaluate(async (key) => await new Promise<void>((resolve, reject) => {
            const request = indexedDB.open("infinite-canvas-v1");
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                const db = request.result;
                const tx = db.transaction(["image_files"], "readwrite");
                tx.objectStore("image_files").delete(key);
                tx.oncomplete = () => { db.close(); resolve(); };
                tx.onerror = () => reject(tx.error);
            };
        }), uploaded.storageKey);
        // 选中图片节点后点击“查看大图”，触发 icon 预览读取（会重新申请过期地址）。
        await page.locator('[data-node-id="media-ttl"]').click();
        await page.getByRole("button", { name: "查看图片详情" }).click();
        const dialog = page.getByRole("dialog", { name: "图片详情" });
        await expect(dialog).toBeVisible({ timeout: 20_000 });
        await expect(dialog.locator("img")).toBeVisible({ timeout: 20_000 });
        await expect.poll(() => signBodies.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
    } finally {
        await page.unroute("**/drama_forge/v1/files/urls*");
        await deleteCanvas(context, canvasId, [seed.jsonFileId]);
        await deleteFile(context, uploaded.id);
    }
});

test("下载返回 403 时重新换链一次", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const fileName = `e2e-media-403-${Date.now()}.png`;
    const uploaded = await uploadImage(context, fileName);
    const canvasId = `e2e-media-403-${Date.now()}`;
    const node: CanvasNode = { id: "media-403", type: "image", title: "403 重签", position: { x: 100, y: 100 }, width: 640, height: 256, metadata: { storageKey: uploaded.storageKey, content: "" } };
    const seed = await seedCanvas(context, canvasId, documentWithNode(node, "e2e-media-403重签"), "e2e-media-403重签");
    const signBodies: string[] = [];
    const downloadCounts: number[] = [];
    await page.route("**/drama_forge/v1/files/urls*", (route) => { signBodies.push(route.request().postData() ?? ""); return route.continue(); });
    await page.route((url) => url.hostname.endsWith("cos.ap-beijing.myqcloud.com") && url.pathname.includes(fileName), (route) => {
        downloadCounts.push(1);
        if (downloadCounts.length === 1) return route.fulfill({ status: 403, body: "" });
        return route.fulfill({ status: 200, contentType: "image/png", body: imageBytes });
    });
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await expect(page.locator("[data-node-id] img").first()).toBeVisible({ timeout: 30_000 });
        expect(signBodies.length, "403 后应重新换链一次").toBeGreaterThanOrEqual(2);
        expect(downloadCounts.length, "403 后应再下载一次").toBeGreaterThanOrEqual(2);
    } finally {
        await page.unroute("**/drama_forge/v1/files/urls*");
        await deleteCanvas(context, canvasId, [seed.jsonFileId]);
        await deleteFile(context, uploaded.id);
    }
});

test("批量换链请求每批不超过 100 个对象键", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = `e2e-media-chunk-${Date.now()}`;
    const keys = Array.from({ length: 101 }, (_, index) => `LLM/generate_store/e2e-chunk/${Date.now()}-${index}.png`);
    const nodes = keys.map((storageKey, index) => ({ id: `chunk-${index}`, type: "image", title: "批量换链", position: { x: 20 + (index % 10) * 70, y: 20 + Math.floor(index / 10) * 60 }, width: 40, height: 40, metadata: { storageKey, content: "" } }));
    const now = new Date().toISOString();
    const seed = await seedCanvas(context, canvasId, { schemaVersion: 1, id: String(projectId), title: "e2e-media-批量换链", nodes, connections: [], createdAt: now, updatedAt: now }, "e2e-media-批量换链");
    const bodies: string[][] = [];
    await page.route("**/drama_forge/v1/files/urls*", (route) => {
        const payload = JSON.parse(route.request().postData() ?? "{}") as { storagePaths?: string[] };
        const storagePaths = payload.storagePaths ?? [];
        bodies.push(storagePaths);
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { expiresInSeconds: 10800, results: storagePaths.map((storagePath) => ({ storagePath, error: "e2e-chunk" })) } }) });
    });
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await expect.poll(() => new Set(bodies.flat()).size, { timeout: 60_000, intervals: [500] }).toBe(101);
        expect(Math.max(...bodies.map((paths) => paths.length)), "单批不应超过 100 个对象键").toBeLessThanOrEqual(100);
        expect(bodies.length, "应合并为多批请求而不是逐个申请").toBeGreaterThanOrEqual(2);
    } finally {
        await page.unroute("**/drama_forge/v1/files/urls*");
        await deleteCanvas(context, canvasId, [seed.jsonFileId]);
    }
});

test("复制粘贴节点不重复上传媒体", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const uploaded = await uploadImage(context, `e2e-media-copy-${Date.now()}.png`);
    const canvasId = `e2e-media-copy-${Date.now()}`;
    const node: CanvasNode = { id: "media-copy", type: "image", title: "可复制媒体", position: { x: 120, y: 120 }, width: 240, height: 160, metadata: { storageKey: uploaded.storageKey, content: "" } };
    const seed = await seedCanvas(context, canvasId, documentWithNode(node, "e2e-media-复制"), "e2e-media-复制");
    const uploads: string[] = [];
    page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/files/upload")) uploads.push(request.url()); });
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        await expect(page.locator("[data-node-id] img").first()).toBeVisible({ timeout: 30_000 });
        await page.locator('[data-node-id="media-copy"]').click();
        await page.keyboard.press("Control+c");
        await page.keyboard.press("Control+v");
        await expect(page.locator("[data-node-id]")).toHaveCount(2, { timeout: 20_000 });
        await expect.poll(async () => {
            const item = await canvasItem(context, canvasId);
            if (!item?.jsonUrl) return 0;
            return ((await canvasDocument(context, item.jsonUrl)).nodes ?? []).length;
        }, { timeout: 20_000, intervals: [500] }).toBe(2);
        expect(uploads, "复制节点不应重新上传媒体").toHaveLength(0);
        const document = await canvasDocument(context, (await canvasItem(context, canvasId))!.jsonUrl!);
        const keys = (document.nodes ?? []).map((entry) => entry.metadata?.storageKey ?? "");
        expect(keys).toEqual([uploaded.storageKey, uploaded.storageKey]);
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId]);
        await deleteFile(context, uploaded.id);
    }
});

test("上传被后端拒绝时提示且不建节点", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = `e2e-media-reject-${Date.now()}`;
    const seed = await seedCanvas(context, canvasId, blankDocument("e2e-media-拒绝"), "e2e-media-拒绝");
    await page.route("**/drama_forge/v1/files/upload*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 40006, message: "文件过大", data: null }) }));
    try {
        await page.goto(canvasPath(canvasId));
        await waitForCanvasPage(page);
        const [chooser] = await Promise.all([
            page.waitForEvent("filechooser"),
            page.locator('[data-canvas-action="builtin:upload"]').click(),
        ]);
        await chooser.setFiles({ name: `e2e-media-reject-${Date.now()}.png`, mimeType: "image/png", buffer: imageBytes });
        await expect(page.getByText("媒体文件未被云端接受，请检查文件大小后重试。")).toBeVisible({ timeout: 20_000 });
        await expect(page.locator("[data-node-id]")).toHaveCount(0);
    } finally {
        await page.unroute("**/drama_forge/v1/files/upload*");
        await deleteCanvas(context, canvasId, [seed.jsonFileId]);
    }
});

test("媒体请求未登录时跳转登录页", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    const canvasId = `e2e-media-unauth-${Date.now()}`;
    const node: CanvasNode = { id: "media-unauth", type: "image", title: "未登录媒体", position: { x: 100, y: 100 }, width: 320, height: 200, metadata: { storageKey: `LLM/generate_store/e2e-unauth/${Date.now()}.png`, content: "" } };
    const seed = await seedCanvas(context, canvasId, documentWithNode(node, "e2e-media-未登录媒体"), "e2e-media-未登录媒体");
    await page.route("**/drama_forge/v1/files/urls*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 40101, message: "账号未登录", data: null }) }));
    await page.route("https://ucgc.le.com/", (route) => route.fulfill({ status: 200, body: "login" }));
    try {
        await page.goto(canvasPath(canvasId));
        // 媒体换链 40101 会在画布页加载过程中直接跳转登录页，不能先等画布标题。
        await page.waitForURL(/^https:\/\/ucgc\.le\.com\/?$/, { timeout: 20_000 });
    } finally {
        await deleteCanvas(context, canvasId, [seed.jsonFileId]);
    }
});
