# 构建 Vite 前端产物（云端模式）；构建镜像使用公司 node-cn:24。
FROM reg-sre.lecloud.com/usercenter/node-cn:24 AS web-build

USER root
RUN npm install --global pnpm@12.6.0
WORKDIR /home/node/infinite-canvas
RUN chown node:node /home/node/infinite-canvas

USER node
COPY --chown=node:node . .
RUN pnpm install --frozen-lockfile --ignore-scripts \
    && VITE_RUNTIME_MODE=cloud pnpm build:web

# 运行镜像：只启动静态前端，AI 请求由浏览器前台直连用户自己的接口。
FROM nginx:1.27-alpine

COPY --from=web-build /home/node/infinite-canvas/apps/web/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/web/docker-entrypoint.sh /docker-entrypoint.d/40-runtime-config.sh
RUN chmod +x /docker-entrypoint.d/40-runtime-config.sh

EXPOSE 3000
