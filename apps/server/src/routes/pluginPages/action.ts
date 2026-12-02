import { Router } from "express";
import { z } from "zod";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { mkdir, readFile } from "@toonflow/file";
import type { AssistantMessage, Context } from "@earendil-works/pi-ai";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import u from "@/utils";

export default Router().post("/", validateFields({ name: u.nodePlugins.nodeNameSchema, action: z.enum(["status", "install", "start", "stop", "sync"]), directory: z.string().min(1).max(4096), args: z.record(z.string(), z.json()).optional() }), async (req, res) => {
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("Chức năng plugin này chỉ dành cho ứng dụng Toonflow cục bộ."), { status: 403 });
  const directory = await u.workspace.resolveWorkspace(req, req.body.directory);
  const owner = u.multiTenant.requestIdentity(req);
  const origin = `${req.protocol}://${req.get("host")}`;
  const headers = { "content-type": "application/json", "x-toonflow-workspace": "1", "accept-language": "vi", origin, ...(req.get("cookie") ? { cookie: req.get("cookie")! } : {}), ...(req.get("authorization") ? { authorization: req.get("authorization")! } : {}) };
  const name = req.body.name as string;
  if (!(await u.nodePlugins.readNode(name)).page) throw Object.assign(new Error("Plugin chưa đăng ký trang riêng."), { status: 400 });
  const loaded = await u.nodePlugins.loadNodeServerTool(name);
  if (typeof loaded.module.pageAction !== "function") throw Object.assign(new Error("Plugin chưa cung cấp dịch vụ trang."), { status: 400 });
  const dataDirectory = resolve(dirname(u.conf.path), "pluginData", name, createHash("sha256").update(directory).digest("hex").slice(0, 24));
  await mkdir(dataDirectory, { recursive: true });
  const context = {
    directory, dataDirectory,
    async models() { return [...(await u.ai.listAiModels()).map(item => ({ ...item, type: "text" })), ...await u.mediaGeneration.listMediaModels()]; },
    async startMedia(type: "image" | "video", input: unknown, id: string) {
      z.uuid().parse(id);
      const schema = type === "image" ? u.mediaSchemas.imageGenerationSchema : u.mediaSchemas.videoGenerationSchema;
      const request = schema.parse(input);
      await u.mediaTasks.start(directory, id, type, request, { nodeId: `plugin:${name}` }, owner);
      return { taskId: id };
    },
    statusMedia(ids: string[]) { return u.mediaTasks.status(directory, z.array(z.uuid()).max(100).parse(ids), true, owner); },
    async writeReference(content: Uint8Array, mimeType: string) {
      if (content.byteLength > 100 * 1024 * 1024) throw new Error("Tệp tham chiếu vượt quá 100 MB.");
      const extension = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/x-m4v": "m4v", "audio/mpeg": "mp3", "audio/wav": "wav" } as Record<string, string>)[mimeType];
      if (!extension) throw new Error("Định dạng tham chiếu chưa được hỗ trợ.");
      const path = `assets/huobaoReferences/${createHash("sha256").update(content).digest("hex")}.${extension}`;
      const { path: target } = await u.workspaceFile.resolveWorkspacePath(directory, path, true);
      await mkdir(dirname(target), { recursive: true });
      await u.workspaceFile.writeWorkspaceFile(target, content, true).catch((cause: NodeJS.ErrnoException) => { if (cause.code !== "EEXIST") throw cause; });
      return { path, mimeType };
    },
    async readMedia(path: string) { return readFile((await u.workspaceFile.resolveWorkspacePath(directory, path)).path); },
    async complete(providerId: string, modelId: string, input: Context, signal: AbortSignal) {
      const response = await fetch(`${origin}/api/ai/generate`, { method: "POST", headers, body: JSON.stringify({ providerId, modelId, context: input, directory, requestId: crypto.randomUUID() }), signal });
      if (!response.ok) { const result = await response.json() as { message?: string }; throw new Error(result.message || "Không gửi được yêu cầu AI tới Toonflow."); }
      const text = await response.text();
      for (const line of text.split(/\r?\n/)) {
        if (!line.startsWith("data:")) continue;
        const event = JSON.parse(line.slice(5).trim()) as { type: string; message?: AssistantMessage | string };
        if (event.type === "error") throw new Error(typeof event.message === "string" ? event.message : "AI chưa hoàn thành yêu cầu.");
        if (event.type === "done" && event.message && typeof event.message === "object" && event.message.role === "assistant") return event.message;
      }
      throw new Error("Kết nối AI kết thúc trước khi nhận được kết quả hoàn chỉnh.");
    },
  };
  res.set("Cache-Control", "no-store").json(success(await loaded.module.pageAction(req.body.action, req.body.args ?? {}, context)));
});
