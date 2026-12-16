import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * 云端资产库项目作用域的真实链路用例。
 * 只写 group_id=3 / project_id=61；画布、上传文件统一 e2e-scope- 前缀并自清理。
 */
test.describe.configure({ mode: "serial" });

const groupId = "3";
const projectId = "61";
const otherProjectId = "999999";
const cloudOrigin = "https://ucgc.le.com";
const cloudProxy = "http://127.0.0.1:8899";
const cloudBase = `${cloudOrigin}/drama_forge/v1`;
const token = process.env.CLOUD_SSO_TK;
const imageBytes = readFileSync(fileURLToPath(new URL("../assets/packycode.png", import.meta.url)));

type CanvasItem = { id?: number; canvasId: string; title?: string; jsonUrl?: string; jsonFileId?: number; isOwner?: boolean };
type CloudEnvelope<T> = { code: number; message?: string; data: T };
type UploadedFile = { id?: number; storagePath?: string };
type FileItem = { id?: number; originalName?: string; storeName?: string };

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

/** 允许测试中途改写 project_id 后再刷新；已有键时不覆盖。 */
async function useCloudIdsIfMissing(page: Page) {
    await page.addInitScript(([groupId, projectId]) => {
        if (!localStorage.getItem("group_id")) localStorage.setItem("group_id", groupId);
        if (!localStorage.getItem("project_id")) localStorage.setItem("project_id", projectId);
    }, [groupId, projectId]);
}

/** 新建画布与资产文件统一 e2e-scope- 前缀：固定测试会话随机源，不进入产品代码。 */
async function useE2eIds(page: Page, seed: string) {
    await page.addInitScript((seed: string) => {
        const alphabet = "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict";
        const native = crypto.getRandomValues.bind(crypto);
        let counter = 0;
        const rewrite = (array: ArrayBufferView) => {
            const size = array.byteLength;
            if (size < 8) return native(array as Uint8Array);
            counter += 1;
            const target = (`e2e-scope-${seed}-${counter}` + "0".repeat(64)).slice(0, size);
            const view = array as Uint8Array;
            for (let index = 0; index < size; index += 1) view[index] = alphabet.indexOf(target[size - 1 - index]);
            return array;
        };
        Object.defineProperty(crypto, "getRandomValues", { configurable: true, value: rewrite });
    }, seed);
}

function canvasPath(canvasId?: string) {
    return canvasId ? `/canvas?canvasId=${encodeURIComponent(canvasId)}` : "/canvas";
}

function blankDocument(title: string) {
    const now = new Date().toISOString();
    return { schemaVersion: 1, id: String(projectId), title, nodes: [], connections: [], createdAt: now, updatedAt: now };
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

async function canvasItem(context: BrowserContext, canvasId: string) {
    return (await listCanvases(context)).find((item) => item.canvasId === canvasId) ?? null;
}

async function deleteFile(context: BrowserContext, fileId: number | undefined) {
    if (fileId === undefined) return;
    const response = await context.request.delete(`${cloudBase}/files/${fileId}`);
    const body = response.ok() ? ((await response.json()) as CloudEnvelope<null>) : null;
    expect(body?.code, `清理文件 ${fileId} 失败：${body?.message ?? `HTTP ${response.status()}`}`).toBe(0);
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

async function openAssetsTab(page: Page) {
    await page.getByRole("button", { name: "展开面板" }).click();
    await page.getByRole("button", { name: "资产", exact: true }).click();
}

async function openDefaultFolder(page: Page) {
    await page.getByRole("button", { name: /默认素材/ }).click();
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

test("同项目多个画布共享资产库", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIds(page);
    await useE2eIds(page, String(Date.now()));
    const canvasB = `e2e-scope-b-${Date.now()}`;
    const cleanup = new Map<string, number | undefined>();
    let canvasA = "";
    let fileId: number | undefined;
    try {
        const seededB = await seedCanvas(context, canvasB, "e2e-scope-画布B");
        cleanup.set(canvasB, seededB.jsonFileId);
        await page.goto(canvasPath());
        await waitForCanvasPage(page);
        const saved = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/drama_forge/v1/canvases"), { timeout: 20_000 });
        const uploaded = await importImage(page, `e2e-scope-${Date.now()}.png`);
        fileId = uploaded.fileId;
        const saveResponse = await saved;
        expect(saveResponse.ok()).toBeTruthy();
        const saveBody = (await saveResponse.json()) as CloudEnvelope<CanvasItem>;
        expect(saveBody.code, saveBody.message).toBe(0);
        canvasA = saveBody.data.canvasId ?? "";
        if (canvasA) cleanup.set(canvasA, saveBody.data.jsonFileId);
        await waitSaved(page);
        canvasA ||= new URL(page.url()).searchParams.get("canvasId") ?? "";
        expect(canvasA.startsWith("e2e-"), `新建画布未生成 e2e- 前缀：${canvasA}`).toBeTruthy();
        const itemA = await canvasItem(context, canvasA);
        expect(itemA, `项目 61 中找不到新建画布 ${canvasA}`).not.toBeNull();
        cleanup.set(canvasA, itemA?.jsonFileId);
        await openAssetsTab(page);
        await expect(page.getByRole("button", { name: /默认素材/ })).toContainText("1 项", { timeout: 15_000 });
        await openDefaultFolder(page);
        await expect(page.getByRole("button", { name: "插入画布" })).toHaveCount(1, { timeout: 15_000 });
        console.log(`[cloud-asset-library-scope] shared canvasA=${canvasA} canvasB=${canvasB} objectKey=${uploaded.storageKey}`);

        await page.goto(canvasPath(canvasB));
        await waitForCanvasPage(page);
        await openAssetsTab(page);
        await expect(page.getByRole("button", { name: /默认素材/ })).toContainText("1 项", { timeout: 15_000 });
        await openDefaultFolder(page);
        await expect(page.getByRole("button", { name: "插入画布" })).toHaveCount(1, { timeout: 15_000 });
        await page.screenshot({ path: "test-results/cloud-asset-library-scope-shared.png", fullPage: false });
    } finally {
        for (const [canvasId, jsonFileId] of cleanup) await deleteCanvas(context, canvasId, [jsonFileId]);
        await deleteFile(context, fileId);
    }
});

test("不同项目资产库互不可见", async ({ page, context }) => {
    await useCloudLogin(context);
    await useCloudIdsIfMissing(page);
    await page.route(`**/drama_forge/v1/projects/${otherProjectId}`, (route) => route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ code: 0, message: "success", data: { id: Number(otherProjectId), projectKind: 2 } }),
    }));
    try {
        await page.goto(canvasPath());
        await waitForCanvasPage(page);
        await openAssetsTab(page);
        await page.locator('aside input[type=file][accept^="image/*,video/*"]').setInputFiles({ name: `e2e-scope-local-${Date.now()}.png`, mimeType: "image/png", buffer: imageBytes });
        await expect(page.getByText("已添加 1 个资产", { exact: true })).toBeVisible({ timeout: 20_000 });
        await expect(page.getByRole("button", { name: /默认素材/ })).toContainText("1 项", { timeout: 15_000 });
        await page.reload();
        await waitForCanvasPage(page);
        await openAssetsTab(page);
        await expect(page.getByRole("button", { name: /默认素材/ })).toContainText("1 项", { timeout: 15_000 });

        await page.evaluate((projectId) => localStorage.setItem("project_id", projectId), otherProjectId);
        const writes: string[] = [];
        page.on("request", (request) => {
            if (request.method() !== "GET" && request.method() !== "HEAD" && request.url().includes("/drama_forge/v1/")) writes.push(`${request.method()} ${request.url()}`);
        });
        await page.goto(canvasPath());
        await waitForCanvasPage(page);
        await openAssetsTab(page);
        await expect(page.getByRole("button", { name: /默认素材/ })).toContainText("0 项", { timeout: 15_000 });
        await openDefaultFolder(page);
        await expect(page.getByRole("button", { name: "插入画布" })).toHaveCount(0);
        expect(writes, "切换项目不应产生云端写请求").toEqual([]);
        await page.screenshot({ path: "test-results/cloud-asset-library-scope-isolated.png", fullPage: false });
    } finally {
        await page.unroute(`**/drama_forge/v1/projects/${otherProjectId}`);
    }
});

test("测试项目没有残留的资产作用域画布与文件", async ({ context }) => {
    await useCloudLogin(context);
    const canvases = await listCanvases(context);
    expect(canvases.filter((item) => item.canvasId.startsWith("e2e-scope-")).map((item) => item.canvasId)).toEqual([]);
    const files = await context.request.get(`${cloudBase}/files?store_name=e2e-scope-&pageSize=200`);
    expect(files.ok()).toBeTruthy();
    const body = (await files.json()) as CloudEnvelope<{ list?: FileItem[] }>;
    expect(body.code, body.message).toBe(0);
    const leftovers = (body.data.list ?? []).filter((item) => (item.originalName ?? item.storeName ?? "").includes("e2e-scope-"));
    expect(leftovers.map((item) => item.id), "测试项目仍有未清理的 e2e-scope- 文件").toEqual([]);
});
