# 构建 Vite 前端产物（云端模式）；构建镜像使用公司 node-cn:24。
FROM reg-sre.lecloud.com/usercenter/node-cn:24 AS frontend

USER root
RUN npm install --global pnpm@12.6.0
WORKDIR /home/node/infinite-canvas
RUN chown node:node /home/node/infinite-canvas

USER node
COPY --chown=node:node . .
RUN pnpm install --frozen-lockfile --ignore-scripts \
    && VITE_RUNTIME_MODE=cloud VITE_BASE=/canvas/ pnpm build:web
