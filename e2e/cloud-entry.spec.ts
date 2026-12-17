import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const groupId = "3";
const projectId = "61";
const token = process.env.CLOUD_SSO_TK;

/** 前置页面写入的上下文。 */
async function withContext(page: Page, search = "") {
    await page.addInitScript(
        ([groupId, projectId]) => {
            localStorage.setItem("group_id", groupId);
            localStorage.setItem("project_id", projectId);
        },
        [groupId, projectId],
    );
    return `/canvas${search}`;
}

async function useSsoCookie(context: BrowserContext) {
    // 入口用例只需 Cookie 存在，缺上下文时不会发出云端请求，因此不依赖真实登录态。
    await context.addCookies([{ name: "sso_tk", value: token ?? "e2e-sso-tk", domain: "ucgc.le.com", path: "/", secure: true, sameSite: "Lax" }]);
}

function trackCloudRequests(page: Page) {
    const requests: string[] = [];
    page.on("request", (request) => {
        if (request.url().includes("/drama_forge/") || request.url().includes("/general/")) requests.push(`${request.method()} ${request.url()}`);
    });
    return requests;
}

async function mockProjects(page: Page, body: unknown, status = 200) {
    await page.route("**/drama_forge/v1/projects/*", (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) }));
}

async function mockCanvases(page: Page, list: unknown[]) {
    await page.route("**/drama_forge/v1/canvases*", (route) =>
        route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ code: 0, message: "success", data: { total: list.length, page: 1, pageSize: 200, list } }) }),
    );
}

test("使用 group_id/project_id 正常进入画布", async ({ page, context }) => {
    test.skip(!token, "未设置 CLOUD_SSO_TK，跳过真实联调");
    await useSsoCookie(context);
    await withContext(page);
    await page.goto("/canvas");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page).toHaveURL(/\/canvas\/61/);
    await expect(page.getByRole("navigation", { name: "主导航" })).toHaveCount(0);
});

test("sso_tk 存在但缺少团队或项目时显示无权限提示且不跳转登录页", async ({ page, context }) => {
    await useSsoCookie(context);
    expect((await context.cookies("https://ucgc.le.com")).some((cookie) => cookie.name === "sso_tk" && cookie.value)).toBeTruthy();
    const requests = trackCloudRequests(page);
    await page.goto("/canvas");
    const alert = page.getByRole("alert");
    await expect(alert).toHaveText("无权限访问画布");
    await expect(alert).not.toContainText("403");
    await expect(alert).not.toContainText("缺少团队或项目信息");
    await expect(page).toHaveURL("https://ucgc.le.com/canvas");
    await expect(page.getByTitle(/双击修改画布名称|他人画布，仅可查看/)).toHaveCount(0);
    expect(requests, "缺少上下文时不应发起云端请求").toEqual([]);

    await page.route("https://ucgc.le.com/", (route) => route.fulfill({ status: 200, body: "home" }));
    await page.getByRole("button", { name: "返回" }).click();
    await page.waitForURL(/^https:\/\/ucgc\.le\.com\/?$/);
});

test("旧键 groupId/projectId 不再生效", async ({ page, context }) => {
    await useSsoCookie(context);
    await page.addInitScript(() => {
        localStorage.setItem("groupId", "3");
        localStorage.setItem("projectId", "61");
    });
    const requests = trackCloudRequests(page);
    await page.goto("/canvas");
    const alert = page.getByRole("alert");
    await expect(alert).toHaveText("无权限访问画布");
    await expect(alert).not.toContainText("403");
    await expect(page).toHaveURL("https://ucgc.le.com/canvas");
    expect(requests, "旧键不应被当作云端上下文").toEqual([]);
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
