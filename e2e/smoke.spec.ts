import { expect, test } from "@playwright/test";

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
