import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

// 联调凭证只来自本地的 .env.e2e（已被 gitignore），任何对话直接跑 pnpm test:e2e 即可，无需索取。
const envFile = fileURLToPath(new URL("./.env.e2e", import.meta.url));
if (existsSync(envFile)) {
    for (const line of readFileSync(envFile, "utf8").split("\n")) {
        const matched = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
        if (matched && !process.env[matched[1]]) process.env[matched[1]] = matched[2].replace(/^["']|["']$/g, "");
    }
}

/**
 * 两种运行环境分别启动：本地工作台与被裁成画布页的云端模式。
 * 云端联调通过浏览器级 DNS 覆盖把 ucgc.le.com 指向本机，页面与接口同源，
 * 不修改系统 hosts，也不影响日常浏览。
 */
const cloudOrigin = "https://ucgc.le.com";
const cloudProxy = "http://127.0.0.1:8899";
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
            testMatch: /cloud-(entry|canvas-store|media-files|canvas-surface|model-gateway|asset-library-scope)\.spec\.ts/,
            use: {
                ...devices["Desktop Chrome"],
                baseURL: cloudOrigin,
                ignoreHTTPSErrors: true,
                proxy: { server: cloudProxy },
            },
        },
    ],
    webServer: [
        {
            command: "node e2e/support/cloud-origin-proxy.mjs",
            port: 8899,
            reuseExistingServer: false,
            timeout: 60_000,
        },
        {
            // 用 exec 直接起 vite：pnpm 作为中间层不透传 SIGTERM，会让测试收尾挂住、端口不释放。
            command: "cd apps/web && VITE_RUNTIME_MODE=local exec ./node_modules/.bin/vite --host 0.0.0.0 --port 3000",
            url: "http://localhost:3000",
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
        },
        {
            command: `cd apps/web && E2E_WEB_ROOT=${webRoot} VITE_RUNTIME_MODE=cloud VITE_CLOUD_E2E_TARGET=${backendTarget} exec ./node_modules/.bin/vite --config ../../packages/workbench/vite.e2e.ts --host 0.0.0.0 --port 3001 --strictPort`,
            port: 3001,
            reuseExistingServer: false,
            timeout: 120_000,
        },
    ],
});
