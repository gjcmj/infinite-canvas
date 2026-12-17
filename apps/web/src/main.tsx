import "@infinite-canvas/workbench/styles/app.css";
import { startBrowser } from "@infinite-canvas/workbench/startup/browser";

import "./entry-error.css";

const cloudMode = import.meta.env.VITE_RUNTIME_MODE !== "local";
const homeUrl = "https://ucgc.le.com";

type FailureView = { title: string; description?: string; icon: "lock" | "alert"; action: "home" | "reload" };

function failureView(error: unknown): FailureView {
    const problem = typeof error === "object" && error !== null && "problem" in error ? (error as { problem?: string }).problem : undefined;
    if (!cloudMode) return { title: "无法打开画布", description: "请确认浏览器允许保存网站数据，然后重试。", icon: "alert", action: "reload" };
    if (problem === "MISSING_CONTEXT") return { title: "无权限访问画布", icon: "lock", action: "home" };
    if (problem === "INVALID_CANVAS_ID") return { title: "无法打开画布", description: "画布标识无效，请从项目入口重新进入。", icon: "alert", action: "home" };
    if (problem === "PROJECT_NOT_CANVAS") return { title: "无法打开画布", description: "当前项目不是无限画布项目，无法打开画布。", icon: "alert", action: "home" };
    if (problem === "CANVAS_NOT_FOUND") return { title: "无法打开画布", description: "画布不存在或已被删除。", icon: "alert", action: "home" };
    if (problem === "CANVAS_UNREADABLE") return { title: "无法打开画布", description: "画布内容读取失败，请稍后重试。", icon: "alert", action: "reload" };
    return { title: "无法打开画布", description: "暂时无法打开画布，请稍后重试。", icon: "alert", action: "reload" };
}

const icons = {
    lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="11" x="4" y="10" rx="2.5"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path><path d="M12 14v3"></path></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"></path><path d="M12 17h.01"></path><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"></path></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"></path><path d="m11 18-6-6 6-6"></path></svg>',
    reload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><path d="M21 3v6h-6"></path></svg>',
};

function renderFailure(error: unknown) {
    console.error("[web] startup failed", error);
    const root = document.getElementById("root")!;
    const view = failureView(error);
    const page = document.createElement("main");
    page.className = "entry-error";
    const card = document.createElement("section");
    card.className = "entry-error-card";
    const icon = document.createElement("div");
    icon.className = "entry-error-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = icons[view.icon];
    const copy = document.createElement("div");
    copy.className = "entry-error-copy";
    copy.setAttribute("role", "alert");
    copy.setAttribute("aria-live", "assertive");
    const title = document.createElement("h1");
    title.className = "entry-error-title";
    title.textContent = view.title;
    copy.append(title);
    if (view.description) {
        const description = document.createElement("p");
        description.className = "entry-error-description";
        description.textContent = view.description;
        copy.append(description);
    }
    const action = document.createElement("button");
    action.type = "button";
    action.className = "entry-error-action";
    action.innerHTML = icons[view.action === "home" ? "home" : "reload"];
    action.append(view.action === "home" ? "返回" : "重试");
    if (view.action === "home") action.title = "返回主页";
    action.onclick = () => {
        if (view.action === "home") location.assign(homeUrl);
        else location.reload();
    };
    card.append(icon, copy, action);
    page.append(card);
    root.replaceChildren(page);
}

const start = cloudMode
    ? () => import("@infinite-canvas/workbench/startup/cloud").then((module) => module.startCloud())
    : startBrowser;

void start().then(() => import("./bootstrap")).catch(renderFailure);
