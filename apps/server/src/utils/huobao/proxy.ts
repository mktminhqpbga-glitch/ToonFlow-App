import http from "node:http";
import https from "node:https";
import type { Request, Response } from "express";

const localOrigin = "http://127.0.0.1:5691";
const omittedHeaders = ["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade", "set-cookie"];

export default function huobaoProxy(req: Request, res: Response) {
  const remote = req.socket.remoteAddress ?? "";
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(remote)) {
    res.status(403).send("Huobao chỉ được mở trên máy đang chạy MacFlow.");
    return;
  }
  const origin = new URL(process.env.TOONFLOW_HUOBAO_ORIGIN || localOrigin);
  if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
    res.status(503).send("Địa chỉ dịch vụ Huobao không hợp lệ.");
    return;
  }
  const path = req.originalUrl.startsWith("/huobao/")
    ? req.originalUrl.slice("/huobao".length) : req.originalUrl;
  const headers: Record<string, string | string[] | number | undefined> = { ...req.headers, host: req.get("host") };
  for (const name of [...omittedHeaders, "authorization", "cookie", "content-security-policy"]) delete headers[name];
  const transport = origin.protocol === "https:" ? https : http;
  const upstream = transport.request(origin, {
    method: req.method, path, headers, timeout: 120000,
  }, incoming => {
    const responseHeaders = { ...incoming.headers };
    for (const name of omittedHeaders) delete responseHeaders[name];
    res.writeHead(incoming.statusCode ?? 502, responseHeaders);
    incoming.pipe(res);
  });
  upstream.on("timeout", () => upstream.destroy(new Error("Huobao không phản hồi.")));
  upstream.on("error", () => {
    if (res.headersSent) res.destroy();
    else res.status(502).send("Huobao chưa khởi động. Mở lại MacFlow rồi thử lại.");
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
}
