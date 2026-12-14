import { expect, test } from "@playwright/test";

test("本地画布保留完整菜单与音频入口", async ({ page }) => {
    await page.goto("/canvas");
    await page.getByRole("button", { name: "新建画布" }).first().click();
    await expect(page.getByTitle(/双击修改画布名称/)).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "打开画布菜单" }).click();
    await expect(page.getByText("主页", { exact: true })).toBeVisible();
    await expect(page.getByText("我的画布", { exact: true })).toBeVisible();
    await expect(page.getByText("导出当前画布", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator('[data-application-action="builtin:agent"]')).toHaveCount(1);
    await expect(page.locator('[data-canvas-action="create:audio"]')).toHaveCount(1);
    await page.locator('[data-application-action="builtin:config"]').click();
    for (const name of ["渠道", "Agent配置", "插件", "本地代理", "对象存储", "偏好设置", "提示词来源", "本地存储"]) await expect(page.getByRole("tab", { name })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.locator('[data-canvas-action="create:audio"]').click();
    await expect(page.locator("[data-node-id]")).toHaveCount(1, { timeout: 10_000 });
});


test("首页加载并渲染主界面", async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    await page.goto("/");
    await expect(page).toHaveTitle(/无限画布/);
    await expect(page.getByRole("navigation", { name: "主导航" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("#root")).not.toBeEmpty();

    expect(pageErrors, `页面运行期错误: ${pageErrors.join(" | ")}`).toEqual([]);
    await page.screenshot({ path: "test-results/home.png", fullPage: false });
});
