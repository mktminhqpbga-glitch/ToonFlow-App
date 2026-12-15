import { Router } from "express";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import u from "@/utils";
import { validateFields } from "@/lib/middleware";

// The plugin owns its child process and URL mapping. The host only transports
// requests for an installed page, after checking the existing workspace boundary.
export default Router().all("/:name/:scope/{*path}", validateFields({ name: u.nodePlugins.nodeNameSchema, scope: z.string().regex(/^[a-f0-9]{24}$/) }, "params"), async (req, res) => {
  const origin = u.mcpControl.getAppOrigin(req);
  if (origin !== `${req.protocol}://${req.get("host")}`) throw Object.assign(new Error("Nguồn truy cập plugin không hợp lệ."), { status: 403 });
  // Browser frame/resource navigations cannot attach the workspace header.
  // Grant it only to this same-origin transport, never to other endpoints.
  req.headers["x-toonflow-workspace"] = "1";
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("Plugin này chỉ dành cho ứng dụng cục bộ."), { status: 403 });
  const metadata = await u.nodePlugins.readNode(String(req.params.name));
  if (!metadata.page) throw Object.assign(new Error("Plugin chưa đăng ký trang riêng."), { status: 404 });
  const { module } = await u.nodePlugins.loadNodeServerTool(String(req.params.name));
  if (typeof module.pageProxyDirectory !== "function" || typeof module.pageProxy !== "function") throw Object.assign(new Error("Plugin chưa hỗ trợ giao diện tích hợp."), { status: 404 });
  const scope = String(req.params.scope);
  const directory = await module.pageProxyDirectory(scope);
  if (typeof directory !== "string" || !directory) throw Object.assign(new Error("Hãy mở lại plugin từ dự án MacFlow."), { status: 404 });
  await u.workspace.resolveWorkspace(req, directory);
  const abort = new AbortController();
  const disconnect = () => abort.abort();
  res.once("close", disconnect);
  try {
    const headers = new Headers();
    for (const name of ["content-type", "accept", "range", "if-range", "if-none-match", "if-modified-since"]) {
      const value = req.get(name);
      if (value) headers.set(name, value);
    }
    let body: string | Uint8Array<ArrayBuffer> | ReadableStream<Uint8Array> | undefined;
    if (!["GET", "HEAD"].includes(req.method)) {
      if (Buffer.isBuffer(req.body)) {
        body = req.body.buffer instanceof ArrayBuffer
          ? new Uint8Array(req.body.buffer, req.body.byteOffset, req.body.byteLength)
          : Uint8Array.from(req.body);
      } else body = req.body !== undefined ? JSON.stringify(req.body) : Readable.toWeb(req) as ReadableStream<Uint8Array>;
    }
    const request = new Request(`${origin}${req.originalUrl}`, { method: req.method, headers, body, signal: abort.signal, ...(body ? { duplex: "half" } : {}) });
    const response: Response = await module.pageProxy(request, scope);
    res.status(response.status);
    for (const [name, value] of response.headers) {
      if (!["connection", "keep-alive", "transfer-encoding", "content-length", "content-encoding", "set-cookie", "access-control-allow-origin", "access-control-allow-credentials"].includes(name)) res.setHeader(name, value);
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "same-origin");
    if (response.body && req.method !== "HEAD") await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), res);
    else res.end();
  } finally { res.off("close", disconnect); }
});
