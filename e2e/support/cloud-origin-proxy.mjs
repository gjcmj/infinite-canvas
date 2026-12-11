import http from "node:http";
import net from "node:net";

/**
 * 云端 e2e 的本机 CONNECT 代理。
 * 页面以生产 Origin（https://ucgc.le.com，不带端口）打开，浏览器把 ucgc.le.com:443 的
 * CONNECT 交给本代理，再转到本机 3001 的 HTTPS 开发服务器；COS 等其它主机按真实地址直连。
 * 这样不修改系统 hosts、不占特权 443 端口，也不改变请求的 Origin，COS 的 CORS 校验保持真实。
 */
const listenPort = Number(process.env.CLOUD_E2E_PROXY_PORT || 8899);
const webPort = Number(process.env.CLOUD_E2E_WEB_PORT || 3001);
const productionHost = "ucgc.le.com";
const localHost = "127.0.0.1";

// 记录所有连接，收到终止信号时一并销毁；否则隧道句柄会让进程挂住，测试结束后端口不释放。
const sockets = new Set();
function track(socket) {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
}

const server = http.createServer((request, response) => {
    let target;
    try {
        target = new URL(request.url ?? "");
    } catch {
        response.writeHead(400).end();
        return;
    }
    const upstream = http.request({
        host: target.hostname === productionHost ? localHost : target.hostname,
        port: target.hostname === productionHost ? webPort : Number(target.port || 80),
        method: request.method,
        path: `${target.pathname}${target.search}`,
        headers: { ...request.headers, host: target.host },
    }, (reply) => {
        response.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(response);
    });
    upstream.on("error", () => response.writeHead(502).end());
    request.pipe(upstream);
});

server.on("connect", (request, clientSocket, head) => {
    const [host, portText] = (request.url ?? "").split(":");
    const port = Number(portText || 443);
    const upstreamHost = host === productionHost ? localHost : host;
    const upstreamPort = host === productionHost ? webPort : port;
    track(clientSocket);
    const upstream = net.connect(upstreamPort, upstreamHost, () => {
        track(upstream);
        clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head.length) upstream.write(head);
        upstream.pipe(clientSocket);
        clientSocket.pipe(upstream);
    });
    upstream.on("error", () => clientSocket.destroy());
    clientSocket.on("error", () => upstream.destroy());
});

server.on("connection", track);

// 隧道连接必须显式销毁，否则进程会挂着、端口不释放，测试收尾随之卡住。
function shutdown() {
    for (const socket of sockets) socket.destroy();
    server.closeAllConnections?.();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

server.listen(listenPort, "127.0.0.1", () => {
    console.log(`[e2e] cloud origin proxy on ${listenPort}: ${productionHost}:443 -> ${localHost}:${webPort}`);
});
