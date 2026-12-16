import { startBrowser } from "@infinite-canvas/workbench/startup/browser";

const cloudMode = import.meta.env.VITE_RUNTIME_MODE !== "local";

function failureText(error: unknown) {
    const problem = typeof error === "object" && error !== null && "problem" in error ? (error as { problem?: string }).problem : undefined;
    if (problem === "MISSING_CONTEXT") return "403 无权限：缺少团队或项目信息，请从项目入口进入画布。";
    if (problem === "INVALID_CANVAS_ID") return "画布标识无效，请从项目入口重新进入。";
    if (problem === "PROJECT_NOT_CANVAS") return "当前项目不是无限画布项目，无法打开画布。";
    if (problem === "CANVAS_NOT_FOUND") return "画布不存在或已被删除。";
    if (problem === "CANVAS_UNREADABLE") return "画布内容读取失败，请稍后重试。";
    return cloudMode ? "暂时无法打开画布，请稍后重试。" : "暂时无法打开画布。请确认浏览器允许保存网站数据，然后重试。";
}

function renderFailure(error: unknown) {
    console.error("[web] startup failed", error);
    const root = document.getElementById("root")!;
    root.textContent = "";
    const message = document.createElement("p");
    message.textContent = failureText(error);
    message.setAttribute("role", "alert");
    const button = document.createElement("button");
    button.textContent = "重试";
    button.onclick = () => location.reload();
    root.append(message, button);
}

const start = cloudMode
    ? () => import("@infinite-canvas/workbench/startup/cloud").then((module) => module.startCloud())
    : startBrowser;

void start().then(() => import("./bootstrap")).catch(renderFailure);
