import basicSsl from "@vitejs/plugin-basic-ssl";
import { defineConfig } from "vite";

import { workbenchViteConfig } from "./vite";

/**
 * 端到端联调配置：从工作台包内加载，避免应用内联共享配置时解析不到依赖。
 * 以 ucgc.le.com 主机名和 HTTPS 暴露页面，并把后端路径代理到真实服务，使页面与接口同源。
 */
const webRoot = process.env.E2E_WEB_ROOT;
const target = process.env.VITE_CLOUD_E2E_TARGET;
if (!webRoot || !target) throw new Error("E2E_WEB_ROOT 与 VITE_CLOUD_E2E_TARGET 必须同时提供");

const base = workbenchViteConfig(new URL(`file://${webRoot}`));

export default defineConfig({
    ...base,
    root: webRoot,
    plugins: [basicSsl(), ...(base.plugins ?? [])],
    server: {
        ...base.server,
        proxy: { "/drama_forge": { target, changeOrigin: true, secure: false }, "/general": { target, changeOrigin: true, secure: false } },
    },
});
