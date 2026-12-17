/** 把站点公共资源路径解析到当前构建的部署前缀（Vite base）。 */
export function publicAsset(path: string) {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)) return path;
    return `${import.meta.env?.BASE_URL ?? "/"}${path.replace(/^\//, "")}`;
}
