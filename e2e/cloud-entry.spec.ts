import { expect, test, type Page } from "@playwright/test";

const groupId = "3";
const projectId = "61";

/** 前置页面写入的上下文。 */
async function withContext(page: Page, search = "") {
    await page.addInitScript(
        ([groupId, projectId]) => {
            localStorage.setItem("groupId", groupId);
            localStorage.setItem("projectId", projectId);
        },
        [groupId, projectId],
    );
    return `/canvas${search}`;
}

async function mockProjects(page: Page, body: unknown, status = 200) {
    await page.route("**/drama_forge/v1/projects/*", (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }));
}

async function mockCanvases(page: Page, list: unknown[]) {
    await page.route("**/drama_forge/v1/canvases*", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { total: list.length, page: 1, pageSize: 200, list } }) }),
    );
}

test("真实登录态进入画布", async ({ page, context }) => {
    const token = process.env.CLOUD_SSO_TK;
    test.skip(!token, "未设置 CLOUD_SSO_TK，跳过真实联调");
    await context.addCookies([{ name: "sso_tk", value: token!, domain: "ucgc.le.com", path: "/", secure: true, sameSite: "Lax" }]);
    await withContext(page);
    await page.goto("/canvas");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page).toHaveURL(/\/canvas\/61/);
    await expect(page.getByRole("navigation", { name: "主导航" })).toHaveCount(0);
});

test("缺少团队或项目信息时给出提示", async ({ page }) => {
    await page.goto("/canvas");
    await expect(page.getByRole("alert")).toHaveText(/缺少团队或项目信息/);
});

test("未登录时跳转登录页", async ({ page }) => {
    await withContext(page);
    await mockProjects(page, { code: 40101, message: "账号未登录", data: null });
    await page.route("https://ucgc.le.com/", (route) => route.fulfill({ status: 200, body: "login" }));
    await page.goto("/canvas?canvasId=c-1");
    await page.waitForURL(/^https:\/\/ucgc\.le\.com\/?$/, { timeout: 15_000 });
});

test("项目类型不是画布项目时阻断进入", async ({ page }) => {
    await withContext(page);
    await mockProjects(page, { code: 0, message: "success", data: { id: 61, projectKind: 1 } });
    await page.goto("/canvas");
    await expect(page.getByRole("alert")).toHaveText(/不是无限画布项目/);
});

test("画布不存在时明确提示而不是空白画布", async ({ page }) => {
    await withContext(page);
    await mockProjects(page, { code: 0, message: "success", data: { id: 61, projectKind: 2 } });
    await mockCanvases(page, []);
    await page.goto("/canvas?canvasId=missing-canvas");
    await expect(page.getByRole("alert")).toHaveText(/画布不存在/);
});

test("云端只暴露画布页，其它路径回到画布入口", async ({ page }) => {
    await withContext(page);
    await mockProjects(page, { code: 0, message: "success", data: { id: 61, projectKind: 2 } });
    await mockCanvases(page, []);
    await page.route("**/general/v1/api/models", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, msg: "success", data: { models: [{ id: "mock-text", name: "e2e-mock-model", capability: "text" }] } }) }));
    await page.route("**/drama_forge/v1/canvas/health*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { groupId: 3, groupName: "e2e 测试组", balance: 0 } }) }));
    await page.goto("/create");
    await expect(page).toHaveURL(/\/canvas\/61/);
    await expect(page.getByRole("navigation", { name: "主导航" })).toHaveCount(0);
});
