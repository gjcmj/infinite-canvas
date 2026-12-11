import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

/**
 * 两种运行环境分别启动：本地工作台与被裁成画布页的云端模式。
 * 云端联调通过浏览器级 DNS 覆盖把 ucgc.le.com 指向本机，页面与接口同源，
 * 不修改系统 hosts，也不影响日常浏览。
 */
const cloudOrigin = "https://ucgc.le.com:3001";
const backendTarget = process.env.CLOUD_BACKEND_TARGET || "https://ucgc.le.com";
const webRoot = fileURLToPath(new URL("./apps/web", import.meta.url));

export default defineConfig({
    testDir: "./e2e",
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 2 : 0,
    reporter: [["list"], ["html", { open: "never" }]],
    use: { trace: "on-first-retry", screenshot: "only-on-failure" },
    projects: [
        {
            name: "local",
            testMatch: /smoke\.spec\.ts/,
            use: { ...devices["Desktop Chrome"], baseURL: "http://localhost:3000" },
        },
        {
            name: "cloud",
            testMatch: /cloud-entry\.spec\.ts/,
            use: {
                ...devices["Desktop Chrome"],
                baseURL: cloudOrigin,
                ignoreHTTPSErrors: true,
                launchOptions: { args: ["--host-resolver-rules=MAP ucgc.le.com 127.0.0.1"] },
            },
        },
    ],
    webServer: [
        {
            command: "VITE_RUNTIME_MODE=local pnpm dev:web",
            url: "http://localhost:3000",
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
        },
        {
            command: `cd apps/web && E2E_WEB_ROOT=${webRoot} VITE_RUNTIME_MODE=cloud VITE_CLOUD_E2E_TARGET=${backendTarget} pnpm exec vite --config ../../packages/workbench/vite.e2e.ts --host 0.0.0.0 --port 3001 --strictPort`,
            port: 3001,
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
        },
    ],
});
