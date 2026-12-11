import { PluginPageView } from "@infinite-canvas/workbench/components/plugins/plugin-contributions";
import { getCloudSession } from "@infinite-canvas/workbench/services/cloud/session";
import { createBrowserRouter, Navigate, Outlet, useLocation } from "react-router-dom";

import { AnalyticsTracker } from "@/components/layout/analytics-tracker";
import UserLayout from "@infinite-canvas/workbench/layouts/user-layout";
import AssetsPage from "@infinite-canvas/workbench/pages/assets";
import CanvasPage from "@infinite-canvas/workbench/pages/canvas";
import CanvasProjectPage from "@infinite-canvas/workbench/pages/canvas/project";
import CreatePage from "@infinite-canvas/workbench/pages/create";
import CreateHistoryPage from "@infinite-canvas/workbench/pages/create/history";
import HomePage from "@infinite-canvas/workbench/pages/home";
import NotFound from "@infinite-canvas/workbench/pages/not-found";
import PromptsPage from "@infinite-canvas/workbench/pages/prompts";

const cloudMode = import.meta.env.VITE_RUNTIME_MODE !== "local";

/** 云端只暴露画布页：不带项目 id 的入口按启动时解析的项目补齐，其余路径一律回画布。 */
function CloudCanvasRedirect() {
    const location = useLocation();
    const session = getCloudSession();
    if (!session) return <NotFound />;
    return <Navigate to={`/canvas/${session.projectId}${location.search}`} replace />;
}

const layout = <UserLayout><AnalyticsTracker /><Outlet /></UserLayout>;

export const router = createBrowserRouter([
    {
        element: layout,
        children: cloudMode
            ? [
                { path: "/canvas/:id", element: <CanvasProjectPage /> },
                { path: "*", element: <CloudCanvasRedirect /> },
            ]
            : [
                { path: "/extensions/:pageId", element: <PluginPageView /> },
                { path: "/", element: <HomePage /> },
                { path: "/create/history", element: <CreateHistoryPage /> },
                { path: "/create", element: <CreatePage /> },
                { path: "/assets", element: <AssetsPage /> },
                { path: "/prompts", element: <PromptsPage /> },
                { path: "/canvas", element: <CanvasPage /> },
                { path: "/canvas/:id", element: <CanvasProjectPage /> },
                { path: "*", element: <NotFound /> },
            ],
    },
]);
