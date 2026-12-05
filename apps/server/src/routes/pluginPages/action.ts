import { Router } from "express";
import { z } from "zod";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { mkdir, readFile } from "@toonflow/file";
import type { AssistantMessage, Context } from "@earendil-works/pi-ai";
import { validateFields } from "@/lib/middleware";
import { success } from "@/lib/responseFormat";
import u from "@/utils";
import { jsonFile } from "@/utils/appUpdates/shared";

export default Router().post("/", validateFields({ name: u.nodePlugins.nodeNameSchema, action: z.string().regex(/^[a-z][a-zA-Z0-9]{0,63}$/), directory: z.string().max(4096).optional(), args: z.record(z.string(), z.json()).optional() }), async (req, res) => {
  if (!u.workspace.isLocalWorkspaceRequest(req)) throw Object.assign(new Error("Chức năng plugin này chỉ dành cho ứng dụng Toonflow cục bộ."), { status: 403 });
  const metadata = await u.nodePlugins.readNode(req.body.name);
  const directory = req.body.directory ? await u.workspace.resolveWorkspace(req, req.body.directory) : "";
  if (!directory && metadata.requiresWorkspace) throw new Error("Hãy chọn một dự án để dùng plugin này.");
  const workspaceDirectory = () => { if (!directory) throw new Error("Hãy chọn một dự án trước khi sử dụng tài nguyên hoặc tạo media."); return directory; };
  const owner = u.multiTenant.requestIdentity(req);
  const origin = `${req.protocol}://${req.get("host")}`;
  const headers = { "content-type": "application/json", "x-toonflow-workspace": "1", "accept-language": "vi", origin, ...(req.get("cookie") ? { cookie: req.get("cookie")! } : {}), ...(req.get("authorization") ? { authorization: req.get("authorization")! } : {}) };
  const name = req.body.name as string;
  if (!metadata.page) throw Object.assign(new Error("Plugin chưa đăng ký trang riêng."), { status: 400 });
  const loaded = await u.nodePlugins.loadNodeServerTool(name);
  if (typeof loaded.module.pageAction !== "function") throw Object.assign(new Error("Plugin chưa cung cấp dịch vụ trang."), { status: 400 });
  const pluginDirectory = resolve(dirname(u.conf.path), "pluginData", name);
  const dataDirectory = resolve(pluginDirectory, createHash("sha256").update(directory).digest("hex").slice(0, 24));
  await mkdir(dataDirectory, { recursive: true });
  async function withMediaStart<T>(action: () => Promise<T>) {
    req.app.locals.updateActiveRequests = (req.app.locals.updateActiveRequests || 0) + 1;
    try {
      const root = process.env.TOONFLOW_UPDATE_ROOT;
      if (root) { const job = await jsonFile<{ running?: boolean; switching?: boolean } | null>(resolve(root, "job.json"), null); if (job?.running && job.switching) throw Object.assign(new Error("Đang chuyển phiên bản. Hàng chờ sẽ tiếp tục sau khi khởi động lại."), { status: 503 }); }
      return await action();
    } finally { req.app.locals.updateActiveRequests--; }
  }
  function parseMedia(type: "image" | "video", input: unknown) {
    const { directory: requestedDirectory, ...payload } = z.object({ directory: z.string().optional() }).passthrough().parse(input);
    if (requestedDirectory && resolve(requestedDirectory) !== workspaceDirectory()) throw Object.assign(new Error("Dự án của tác vụ không khớp với dự án đang mở."), { status: 403 });
    const result = (type === "image" ? u.mediaSchemas.imageGenerationSchema : u.mediaSchemas.videoGenerationSchema).safeParse(payload);
    if (!result.success) {
      const fields: Record<string, string> = { prompt: "prompt và tài liệu ngữ cảnh", providerId: "nhà cung cấp", modelId: "mô hình", ratio: "tỷ lệ", size: "kích thước", resolution: "độ phân giải", duration: "thời lượng", mode: "chế độ tham chiếu", images: "ảnh tham chiếu", videos: "video tham chiếu", other: "cấu hình bổ sung" };
      const details = result.error.issues.map(issue => {
        const field = fields[String(issue.path[0])] ?? String(issue.path[0] || "yêu cầu");
        if (issue.code === "unrecognized_keys") return `Trường không được hỗ trợ: ${issue.keys.join(", ")}.`;
        if (issue.code === "too_big" && issue.path[0] === "prompt") return "Tổng prompt và tài liệu ngữ cảnh vượt quá 100.000 ký tự.";
        return `Thông số ${field} không hợp lệ. Hãy kiểm tra giá trị và định dạng.`;
      });
      throw Object.assign(new Error([...new Set(details)].join("\n")), { status: 400 });
    }
    return result.data;
  }
  const context = {
    directory, dataDirectory, pluginDirectory, studioRequestVersion: 2,
    pageProxyBase: `/api/pluginPages/proxy/${name}/${createHash("sha256").update(directory).digest("hex").slice(0, 24)}/`,
    async styleLibraryDirectory() {
      const root = await u.assets.getAssetsDirectory();
      const target = await u.workspaceFile.resolveWorkspacePath(root, "styles", true);
      await mkdir(target.path, { recursive: true });
      return target.path;
    },
    async sharedAssetsDirectory() {
      workspaceDirectory();
      const root = await u.assets.getAssetsDirectory();
      const path = `plugins/${name}/${createHash("sha256").update(directory).digest("hex").slice(0, 24)}`;
      const target = await u.workspaceFile.resolveWorkspacePath(root, path, true);
      await mkdir(target.path, { recursive: true });
      return target.path;
    },
    parseMedia,
    cancelStudioMedia(id: string) { return u.mediaTasks.cancel(workspaceDirectory(), [z.uuid().parse(id)], owner); },
    statusStudioMedia(ids: string[]) { return u.mediaTasks.status(workspaceDirectory(), z.array(z.uuid()).max(100).parse(ids), false, owner); },
    resumeStudioMedia(id: string) { return withMediaStart(() => u.mediaTasks.status(workspaceDirectory(), [z.uuid().parse(id)], true, owner)); },
    downloadFile(url: string, options?: { accept?: string; signal?: AbortSignal }) { return u.workspaceDownload.downloadPublicFile(url, { signal: options?.signal ? AbortSignal.any([AbortSignal.timeout(25000), options.signal]) : AbortSignal.timeout(25000), maxBytes: 12 * 1024 * 1024, label: "Tài nguyên plugin", httpsOnly: true, accept: options?.accept }); },
    async models() { return [...(await u.ai.listAiModels()).map(item => ({ ...item, type: "text" })), ...await u.mediaGeneration.listMediaModels()]; },
    async startMedia(type: "image" | "video", input: unknown, id: string) {
      z.uuid().parse(id);
      const request = parseMedia(type, input);
      // Background plugin queues participate in the updater's drain barrier too.
      return withMediaStart(async () => {
        await u.mediaTasks.start(workspaceDirectory(), id, type, request, { nodeId: `plugin:${name}` }, owner);
        return { taskId: id };
      });
    },
    statusMedia(ids: string[]) { return u.mediaTasks.status(workspaceDirectory(), z.array(z.uuid()).max(100).parse(ids), true, owner); },
    async writeReference(content: Uint8Array, mimeType: string) {
      if (content.byteLength > 100 * 1024 * 1024) throw new Error("Tệp tham chiếu vượt quá 100 MB.");
      const extension = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov", "video/x-m4v": "m4v", "audio/mpeg": "mp3", "audio/wav": "wav" } as Record<string, string>)[mimeType];
      if (!extension) throw new Error("Định dạng tham chiếu chưa được hỗ trợ.");
      const path = `assets/huobaoReferences/${createHash("sha256").update(content).digest("hex")}.${extension}`;
      const { path: target } = await u.workspaceFile.resolveWorkspacePath(workspaceDirectory(), path, true);
      await mkdir(dirname(target), { recursive: true });
      await u.workspaceFile.writeWorkspaceFile(target, content, true).catch((cause: NodeJS.ErrnoException) => { if (cause.code !== "EEXIST") throw cause; });
      return { path, mimeType };
    },
    async readMedia(path: string) { return readFile((await u.workspaceFile.resolveWorkspacePath(workspaceDirectory(), path)).path); },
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
