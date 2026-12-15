import { createHash, randomBytes } from "node:crypto";
import { dirname, extname, relative, resolve, join } from "node:path";
import { access, cp, mkdir, readFile, realpath, writeAtomic, open } from "@toonflow/file";
import type { Context, AssistantMessage, Message } from "@earendil-works/pi-ai";
import { patchResource } from "./resourcePatch";
import { connectSharedStorage } from "./sharedStorage";
import { isStyleLibraryAction, styleLibraryAction, type StyleLibraryHost } from "@toonflow/node-shared/styleLibrary";
import type { StudioStyle, StudioStyleSummary } from "@toonflow/node-shared/studioContext";

type Model = { providerId: string; modelId: string; routeId?: string; type: string; label: string; providerLabel: string; bridgeId?: string };
type Media = { path: string; mimeType: string; mediaType: string };
interface Host extends StyleLibraryHost {
  directory: string; dataDirectory: string; pageProxyBase: string;
  sharedAssetsDirectory(): Promise<string>;
  models(): Promise<Model[]>;
  startMedia(type: "image" | "video", request: unknown, id: string): Promise<{ taskId: string }>;
  statusMedia(ids: string[]): Promise<{ taskId: string; state?: string; receiptMissing?: boolean; result?: { code: number; message: string; data: Media[] | null } }[]>;
  writeReference(bytes: Uint8Array, mimeType: string): Promise<{ path: string; mimeType: string }>;
  readMedia(path: string): Promise<Buffer>;
  complete(providerId: string, modelId: string, context: Context, signal: AbortSignal): Promise<AssistantMessage>;
}
type Settings = { style?: string; styleId?: string; imageInstructions?: string; videoInstructions?: string; rewriteInstructions?: string; selected?: Record<string, string> };
type State = { host: Host; phase: string; error: string; initializing?: Promise<void>; starting?: Promise<void>; syncingStyles?: Promise<void>; startAbort?: AbortController; enabled?: boolean; recover?: boolean; retryAt?: number; sessionId?: string; setupAbort?: AbortController; setupChild?: Bun.Subprocess; installing?: Promise<void>; child?: Bun.Subprocess; bridge?: Bun.Server<undefined>; origin?: string; proxyToken?: string; settings: Settings; models: Model[]; node?: string; npm?: string; runtimeMajor?: number; installed?: boolean };
const key = Symbol.for("toonflow.huobaoDrama504");
const global = globalThis as typeof globalThis & { [key]?: Map<string, State> };
const states = global[key] ??= new Map<string, State>();
const sourceHash = "d41ae0bf6ae773484607a19fcc5b444182fe2394c627131af92b22d3c870c3b1";
const resourceRevision = process.env.TOONFLOW_HUOBAO_RESOURCE_REVISION ?? "source";
const resourceRoot = resolve(import.meta.dirname, `runtime504${resourceRevision.slice(0, 12)}`);
let installation: Promise<void> | undefined;
const mimeTypes: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".m4v": "video/x-m4v", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
async function exists(path: string) { try { await access(path); return true; } catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return false; throw cause; } }
async function readReady(): Promise<{ sourceHash?: string; resourceRevision?: string; dependencyHash?: string }> { try { return JSON.parse(await readFile(resolve(resourceRoot, ".toonflowReady"), "utf8")); } catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT" || cause instanceof SyntaxError) return {}; throw cause; } }
async function resourceReady() { const ready = await readReady(); return ready.sourceHash === sourceHash && ready.resourceRevision === resourceRevision; }
function mediaEnvironment() {
  const ffmpeg = process.env.FFMPEG_BIN || Bun.which("ffmpeg");
  const ffprobe = process.env.FFPROBE_BIN || Bun.which("ffprobe");
  return { ...(ffmpeg ? { FFMPEG_BIN: ffmpeg } : {}), ...(ffprobe ? { FFPROBE_BIN: ffprobe } : {}) };
}
async function command(args: string[], cwd: string, state: State, environment: Record<string, string> = {}) {
  state.setupAbort?.signal.throwIfAborted();
  const log = await open(resolve(state.host.dataDirectory, "installation.log"), "a");
  try {
    const child = Bun.spawn(args, { cwd, env: { ...process.env, ...environment, ...mediaEnvironment(), PATH: [state.node ? dirname(state.node) : "", process.env.PATH].filter(Boolean).join(process.platform === "win32" ? ";" : ":"), npm_config_cache: resolve(dirname(resourceRoot), "npmCache"), npm_config_devdir: resolve(dirname(resourceRoot), "nodeGypCache"), npm_config_update_notifier: "false", XDG_CACHE_HOME: resolve(dirname(resourceRoot), "cache"), NUXT_TELEMETRY_DISABLED: "1", FFMPEG_BINARY_SKIP_DOWNLOAD: "1" }, stdout: log.fd, stderr: log.fd });
    state.setupChild = child;
    if (await child.exited !== 0) throw new Error(`Không hoàn thành bước ${state.phase}. Xem installation.log trong thư mục dữ liệu plugin.`);
  } finally { state.setupChild = undefined; await log.close(); }
}
async function nodeRuntime(state: State) {
  if (state.runtimeMajor === 22 && state.node && state.npm && await exists(state.node) && await exists(state.npm)) return;
  const node = Bun.which("node");
  const npm = Bun.which("npm");
  if (node && npm) {
    const version = await Bun.spawn([node, "-p", "process.versions.node"], { stdout: "pipe" }).stdout;
    if (Number((await new Response(version).text()).split(".")[0]) === 22) { state.node = node; state.npm = await realpath(npm); state.runtimeMajor = 22; return; }
  }
  const runtime = resolve(dirname(resourceRoot), "nodeRuntime");
  const manifest = resolve(runtime, "runtime.json");
  if (await exists(manifest)) {
    const cached = JSON.parse(await readFile(manifest, "utf8")) as { platform: string; arch: string; directory: string };
    if (cached.platform === process.platform && cached.arch === process.arch && /^node-v22\.\d+\.\d+-(darwin|linux)-(x64|arm64)$/.test(cached.directory)) {
      const nodePath = resolve(runtime, cached.directory, "bin/node");
      const npmPath = resolve(runtime, cached.directory, "lib/node_modules/npm/bin/npm-cli.js");
      if (await exists(nodePath) && await exists(npmPath)) { state.node = nodePath; state.npm = npmPath; state.runtimeMajor = 22; return; }
    }
  }
  if (!["darwin", "linux"].includes(process.platform) || !["x64", "arm64"].includes(process.arch)) throw new Error("Cần Node.js 22 trở lên và npm để cài plugin trên hệ điều hành này.");
  const checksum = await fetch("https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt", { signal: AbortSignal.any([state.setupAbort!.signal, AbortSignal.timeout(30000)]) }).then(response => { if (!response.ok) throw new Error("Không tải được thông tin Node.js."); return response.text(); });
  const suffix = `${process.platform}-${process.arch}.tar.gz`;
  const match = checksum.split("\n").map(line => line.trim().split(/\s+/)).find(parts => parts[1]?.endsWith(suffix));
  if (!match) throw new Error("Không tìm được bộ Node.js phù hợp.");
  const filename = match[1]!;
  await mkdir(runtime, { recursive: true });
  const archive = resolve(runtime, filename);
  const content = new Uint8Array(await fetch(`https://nodejs.org/dist/latest-v22.x/${filename}`, { signal: AbortSignal.any([state.setupAbort!.signal, AbortSignal.timeout(120000)]) }).then(response => { if (!response.ok) throw new Error("Không tải được Node.js."); return response.arrayBuffer(); }));
  if (createHash("sha256").update(content).digest("hex") !== match[0]) throw new Error("Bộ cài Node.js không khớp mã kiểm tra.");
  await writeAtomic(archive, content);
  await command(["tar", "-xzf", archive, "-C", runtime], runtime, state);
  const directory = resolve(runtime, filename.slice(0, -7));
  state.node = resolve(directory, "bin/node"); state.npm = resolve(directory, "lib/node_modules/npm/bin/npm-cli.js");
  state.runtimeMajor = 22;
  await writeAtomic(manifest, JSON.stringify({ platform: process.platform, arch: process.arch, directory: filename.slice(0, -7) }));
}
async function install(state: State) {
  state.setupAbort = new AbortController();
  await nodeRuntime(state);
  state.setupAbort.signal.throwIfAborted();
  if (await resourceReady()) { state.installed = true; state.phase = "Sẵn sàng"; return; }
  state.installed = false;
  installation ??= (async () => {
    state.phase = "Tải Huobao v5.0.4";
    await mkdir(resourceRoot, { recursive: true });
    const archive = resolve(dirname(resourceRoot), "huobao504.tar.gz");
    let content = await exists(archive) ? await readFile(archive) : undefined;
    if (!content || createHash("sha256").update(content).digest("hex") !== sourceHash) {
      const response = await fetch("https://codeload.github.com/chatfire-AI/huobao-drama/tar.gz/refs/tags/v5.0.4", { signal: AbortSignal.any([state.setupAbort!.signal, AbortSignal.timeout(120000)]) });
      if (!response.ok) throw new Error("Không tải được mã nguồn Huobao v5.0.4.");
      content = Buffer.from(await response.arrayBuffer());
      if (createHash("sha256").update(content).digest("hex") !== sourceHash) throw new Error("Mã nguồn Huobao không khớp mã kiểm tra của bản đã chốt.");
      await writeAtomic(archive, content);
    }
    const previous = await readReady();
    await command(["tar", "-xzf", archive, "--strip-components=1", "-C", resourceRoot], resourceRoot, state);
    state.phase = "Tích hợp tiếng Việt và kết nối Toonflow";
    await patchResource(resourceRoot);
    const dependencyHash = createHash("sha256").update(await readFile(resolve(resourceRoot, "backend/package-lock.json"))).update(await readFile(resolve(resourceRoot, "frontend/package-lock.json"))).digest("hex");
    if (previous.dependencyHash !== dependencyHash || !await exists(resolve(resourceRoot, "backend/node_modules/.package-lock.json"))) {
      state.phase = "Cài thư viện backend Huobao";
      await command([state.node!, state.npm!, "ci", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org"], resolve(resourceRoot, "backend"), state);
    }
    state.phase = "Biên dịch backend Huobao";
    await command([state.node!, state.npm!, "run", "bundle"], resolve(resourceRoot, "backend"), state);
    if (previous.dependencyHash !== dependencyHash || !await exists(resolve(resourceRoot, "frontend/node_modules/.package-lock.json"))) {
      state.phase = "Cài thư viện giao diện Huobao";
      await command([state.node!, state.npm!, "ci", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org"], resolve(resourceRoot, "frontend"), state);
    }
    state.phase = "Biên dịch giao diện tiếng Việt Huobao";
    await command([state.node!, state.npm!, "run", "generate"], resolve(resourceRoot, "frontend"), state);
    await writeAtomic(resolve(resourceRoot, ".toonflowReady"), JSON.stringify({ version: "5.0.4", commit: "9c08538cc380f0c397cc8a793573cacdf35dcb44", sourceHash, resourceRevision, dependencyHash }));
  })().finally(() => { installation = undefined; });
  await installation;
  state.installed = true; state.phase = "Sẵn sàng";
}
function decodeModel(id: unknown, state: State) {
  const model = state.models.find(item => item.bridgeId === id);
  if (!model) throw new Error("Mô hình đã chọn không còn khả dụng trong Toonflow. Hãy đồng bộ lại.");
  return model;
}
function uuid(value: string) { const hash = createHash("sha256").update(value).digest("hex"); return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-5${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`; }
function list(value: unknown): string[] { if (!value) return []; if (Array.isArray(value)) return value.map(String); if (typeof value === "string") { try { const array = JSON.parse(value); if (Array.isArray(array)) return array.map(String); } catch {} return [value]; } return []; }
async function reference(value: string, state: State) {
  const data = /^data:([^;,]+);base64,([a-z\d+/=\s]+)$/i.exec(value);
  if (data) return state.host.writeReference(Buffer.from(data[2]!, "base64"), data[1]!);
  let path = value;
  if (/^https?:/i.test(path)) { const url = new URL(path); if (url.origin !== state.origin) throw new Error("Hãy tải tệp tham chiếu vào kho Huobao trước khi tạo."); path = url.pathname; }
  path = path.replace(/^\/+/, "");
  if (!path.startsWith("static/")) throw new Error("Đường dẫn tham chiếu Huobao không hợp lệ.");
  const root = await realpath(resolve(state.host.dataDirectory, "huobao", "static"));
  const source = await realpath(resolve(root, path.slice("static/".length)));
  const relativePath = relative(root, source);
  if (relativePath.startsWith("..") || relativePath.startsWith("/")) throw new Error("Tệp tham chiếu nằm ngoài dữ liệu Huobao.");
  const mimeType = mimeTypes[extname(source).toLowerCase()];
  if (!mimeType) throw new Error("Định dạng tham chiếu không được hỗ trợ.");
  return state.host.writeReference(await readFile(source), mimeType);
}
function conversation(input: Record<string, any>): Context {
  const textContent = (value: unknown) => typeof value === "string" ? value : Array.isArray(value) ? value.filter(part => part?.type === "text").map(part => String(part.text || "")).join("\n") : "";
  const messages: Message[] = [];
  const toolNames = new Map<string, string>((input.messages ?? []).flatMap((item: any) => (item.tool_calls ?? []).map((tool: any) => [tool.id, tool.function.name])));
  const system: string[] = [];
  for (const item of input.messages ?? []) {
    if (item.role === "system" || item.role === "developer") { system.push(textContent(item.content)); continue; }
    if (item.role === "tool") { messages.push({ role: "toolResult", toolCallId: item.tool_call_id, toolName: toolNames.get(item.tool_call_id) || item.name || "tool", content: [{ type: "text", text: textContent(item.content) }], isError: false, timestamp: Date.now() }); continue; }
    if (item.role === "assistant") {
      const content: AssistantMessage["content"] = [];
      if (item.content) content.push({ type: "text", text: textContent(item.content) });
      for (const tool of item.tool_calls ?? []) content.push({ type: "toolCall", id: tool.id, name: tool.function.name, arguments: JSON.parse(tool.function.arguments || "{}") });
      messages.push({ role: "assistant", content, api: "openai-completions", provider: "toonflow", model: input.model, stopReason: item.tool_calls?.length ? "toolUse" : "stop", timestamp: Date.now(), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } });
      continue;
    }
    const content: { type: "text"; text: string }[] | any[] = typeof item.content === "string" ? [{ type: "text", text: item.content }] : (item.content || []).map((part: any) => {
      if (part.type === "text") return part;
      const data = /^data:([^;,]+);base64,(.+)$/s.exec(part.image_url?.url || "");
      if (!data) throw new Error("Tham chiếu văn bản cần ảnh dạng dữ liệu đính kèm.");
      return { type: "image", mimeType: data[1], data: data[2] };
    });
    messages.push({ role: "user", content, timestamp: Date.now() });
  }
  return { systemPrompt: ["Mỗi yêu cầu là tác vụ độc lập. Đọc toàn bộ tài liệu đính kèm trước khi thực hiện. Trả lời giao diện bằng tiếng Việt.", ...system].join("\n\n"), messages, tools: input.tools?.map((item: any) => ({ name: item.function.name, description: item.function.description || item.function.name, parameters: item.function.parameters })) };
}
async function effectiveSettings(state: State) {
  if (!state.settings.styleId) return state.settings;
  const style = await styleLibraryAction("styleRead", { id: state.settings.styleId }, state.host) as StudioStyle;
  return { ...state.settings, style: `PHONG CÁCH CHUNG: ${style.name}\nPhiên bản: ${style.revision}\n${style.text}\n\nBỔ SUNG RIÊNG\n${state.settings.style || ""}` };
}
async function syncStyles(state: State) {
  if (!state.origin || !state.child || state.child.exitCode !== null) return;
  const response = await fetch(`${state.origin}/api/v1/toonflow/styles/sync`, { method: "POST", headers: { authorization: `Bearer ${state.proxyToken}` }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error("Chưa đồng bộ được kho phong cách vào Huobao. Hãy mở lại plugin sau khi cập nhật.");
}
async function handleBridge(request: Request, state: State, token: string): Promise<Response> {
  const url = new URL(request.url);
  if (request.headers.get("authorization") !== `Bearer ${token}` && !(url.pathname.startsWith("/assets/") && url.searchParams.get("token") === token)) return new Response("Không có quyền truy cập.", { status: 403 });
  try {
    if (url.pathname === "/models") return Response.json({ models: state.models, selected: state.settings.selected ?? {} });
    if (url.pathname === "/settings") return Response.json(await effectiveSettings(state));
    if (url.pathname === "/styles") {
      const items = await styleLibraryAction("styleList", {}, state.host) as StudioStyleSummary[];
      const styles: StudioStyle[] = [];
      for (const item of items) styles.push(await styleLibraryAction("styleRead", { id: item.id }, state.host) as StudioStyle);
      return Response.json(styles);
    }
    if (url.pathname.startsWith("/styles/")) return Response.json(await styleLibraryAction("styleRead", { id: url.pathname.slice(8) }, state.host));
    if (url.pathname === "/v1/models") return Response.json({ object: "list", data: state.models.filter(item => item.type === "text").map(item => ({ id: item.bridgeId, object: "model", owned_by: "toonflow" })) });
    if (url.pathname === "/v1/chat/completions") {
      const input = await request.json() as Record<string, any>;
      const model = decodeModel(input.model, state);
      if (model.type !== "text") throw new Error("Hãy chọn mô hình văn bản cho tác vụ này.");
      const context = conversation(input);
      const settings = await effectiveSettings(state);
      context.systemPrompt = `${context.systemPrompt || ""}\n\nTÀI LIỆU PHONG CÁCH\n${settings.style || ""}\n\nYÊU CẦU VIẾT PROMPT\n${settings.rewriteInstructions || ""}`;
      const result = await state.host.complete(model.providerId, model.routeId ?? model.modelId, context, request.signal);
      if (result.stopReason === "error" || result.stopReason === "aborted") throw new Error(result.errorMessage || "AI chưa hoàn thành yêu cầu.");
      const tools = result.content.filter(item => item.type === "toolCall").map(item => ({ id: item.id, type: "function", function: { name: item.name, arguments: JSON.stringify(item.arguments) } }));
      const message = { role: "assistant", content: result.content.filter(item => item.type === "text").map(item => item.text).join(""), ...(tools.length ? { tool_calls: tools } : {}) };
      const finish = tools.length ? "tool_calls" : result.stopReason === "length" ? "length" : "stop";
      const id = `chatcmpl-${crypto.randomUUID()}`;
      const base = { id, created: Math.floor(Date.now() / 1000), model: input.model };
      if (input.stream) {
        const chunk = { ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta: { ...message, ...(tools.length ? { tool_calls: tools.map((item, index) => ({ ...item, index })) } : {}) }, finish_reason: null }] };
        const end = { ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: finish }] };
        return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: ${JSON.stringify(end)}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
      }
      return Response.json({ ...base, object: "chat.completion", choices: [{ index: 0, message, finish_reason: finish }], usage: { prompt_tokens: result.usage.input, completion_tokens: result.usage.output, total_tokens: result.usage.totalTokens } });
    }
    const start = /^\/media\/(image|video)$/.exec(url.pathname);
    if (start && request.method === "POST") {
      const input = await request.json() as Record<string, any>;
      const type = start[1] as "image" | "video";
      if (!Number.isSafeInteger(input.id) || input.id < 1) throw new Error("Mã tác vụ Huobao không hợp lệ.");
      const id = uuid(`${state.host.directory}:${type}:${input.id}`);
      try { const existing = (await state.host.statusMedia([id]))[0]; if (existing && !existing.receiptMissing) return Response.json({ taskId: id }); }
      catch (cause) { if ((cause as { status?: number; code?: string }).status !== 404 && (cause as { code?: string }).code !== "ENOENT") throw cause; }
      const model = decodeModel(input.model, state);
      if (model.type !== type) throw new Error("Loại mô hình không khớp tác vụ.");
      const references = list(input.referenceImages || input.referenceImageUrls);
      const images = await Promise.all(references.map(value => reference(value, state)));
      const payload: Record<string, unknown> = { providerId: model.providerId, modelId: model.routeId ?? model.modelId, prompt: input.prompt, outputDirectory: `assets/huobao${type === "image" ? "Images" : "Videos"}` };
      if (images.length) payload.images = images;
      if (type === "image" && input.size) payload.size = input.size;
      if (type === "image" && input.aspectRatio) payload.ratio = input.aspectRatio;
      if (type === "video") {
        if (input.duration != null) payload.duration = input.duration;
        if (input.aspectRatio) payload.ratio = input.aspectRatio;
        if (input.resolution) payload.resolution = input.resolution;
        if (input.firstFrameUrl) payload.firstFrame = await reference(input.firstFrameUrl, state);
        if (input.lastFrameUrl) payload.lastFrame = await reference(input.lastFrameUrl, state);
        if (!payload.firstFrame && input.imageUrl) payload.firstFrame = await reference(input.imageUrl, state);
        if (input.generateAudio != null) payload.generateAudio = !!input.generateAudio;
        const videos = list(input.referenceVideoUrls); if (videos.length) payload.videos = await Promise.all(videos.map(value => reference(value, state)));
        const audios = list(input.referenceAudioUrls); if (audios.length) payload.audios = await Promise.all(audios.map(value => reference(value, state)));
      }
      return Response.json(await state.host.startMedia(type, payload, id));
    }
    const task = /^\/(?:media\/tasks|assets)\/([a-f\d-]{36})(?:\/(\d+)\.\w+)?$/.exec(url.pathname);
    if (task) {
      const item = (await state.host.statusMedia([task[1]!]))[0];
      if (!item) throw new Error("Không tìm thấy tác vụ Toonflow.");
      if (url.pathname.startsWith("/assets/")) {
        const result = item.result?.data?.[Number(task[2] || 0)];
        if (!result) return new Response("Kết quả chưa sẵn sàng.", { status: 404 });
        return new Response(await state.host.readMedia(result.path), { headers: { "content-type": result.mimeType } });
      }
      if (item.result?.code !== undefined && item.result.code !== 200) return Response.json({ status: "failed", error: item.result.message });
      const result = item.result?.data?.[0];
      const asset = result ? `http://127.0.0.1:${state.bridge!.port}/assets/${item.taskId}/0${extname(result.path) || ".bin"}?token=${token}` : undefined;
      return Response.json({ status: result ? "completed" : "processing", ...(result?.mediaType === "image" ? { imageUrl: asset } : result ? { videoUrl: asset } : {}) });
    }
    return new Response("Không tìm thấy đường dẫn.", { status: 404 });
  } catch (cause) { return Response.json({ error: { message: cause instanceof Error ? cause.message : "Không xử lý được yêu cầu Huobao." } }, { status: 400 }); }
}
async function start(state: State, signal: AbortSignal) {
  signal.throwIfAborted();
  if (state.child && state.child.exitCode === null) return;
  if (state.installing) await state.installing;
  signal.throwIfAborted();
  await install(state);
  signal.throwIfAborted();
  state.phase = "Đang nạp mô hình AI MacFlow";
  state.models = (await state.host.models()).map(model => ({ ...model, bridgeId: `${model.routeId ?? model.modelId}@${model.providerId}` }));
  signal.throwIfAborted();
  const token = randomBytes(32).toString("hex");
  state.bridge?.stop(true);
  state.bridge = Bun.serve({ hostname: "127.0.0.1", port: 0, maxRequestBodySize: 150 * 1024 * 1024, idleTimeout: 255, fetch: request => handleBridge(request, state, token) });
  const reservation = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response() });
  const port = reservation.port; reservation.stop(true);
  state.origin = `http://127.0.0.1:${port}`;
  state.proxyToken = randomBytes(32).toString("hex");
  const data = resolve(state.host.dataDirectory, "huobao");
  await mkdir(data, { recursive: true });
  if (!state.host.pageProxyBase || typeof state.host.sharedAssetsDirectory !== "function") throw new Error("Hãy cập nhật và khởi động lại MacFlow trước khi dùng plugin Huobao mới.");
  state.phase = "Kết nối kho tài nguyên MacFlow";
  await connectSharedStorage(data, await state.host.sharedAssetsDirectory());
  signal.throwIfAborted();
  await cp(resolve(resourceRoot, "backend/workspace"), resolve(data, "workspace"), { recursive: true, force: false });
  signal.throwIfAborted();
  const log = await open(resolve(state.host.dataDirectory, "huobao.log"), "a");
  let child: Bun.Subprocess;
  try { signal.throwIfAborted(); child = Bun.spawn([state.node!, resolve(resourceRoot, "backend/dist/entry/server.mjs")], { cwd: resourceRoot, env: { ...process.env, ...mediaEnvironment(), HUOBAO_VERSION: "5.0.4", HUOBAO_DATA_DIR: data, STORAGE_PATH: resolve(data, "static"), HUOBAO_DESKTOP: "0", HUOBAO_ACCESS_TOKEN: state.proxyToken, SQLITE_PATH: resolve(data, "huobao.sqlite3"), WORKSPACE_PATH: resolve(data, "workspace"), FRONTEND_DIST: resolve(resourceRoot, "frontend/.output/public"), PORT: String(port), TOONFLOW_BRIDGE_ORIGIN: `http://127.0.0.1:${state.bridge.port}`, TOONFLOW_BRIDGE_TOKEN: token }, stdout: log.fd, stderr: log.fd }); state.child = child; }
  finally { await log.close(); }
  void child.exited.then(code => {
    if (state.child !== child || signal.aborted) return;
    state.retryAt = Date.now() + 30000;
    state.phase = "Mất kết nối Huobao";
    state.error = `Tiến trình Huobao đã dừng (mã ${code}). Đang chờ kết nối lại; xem huobao.log để biết nguyên nhân.`;
  });
  for (let index = 0; index < 60; index++) {
    signal.throwIfAborted();
    if (child.exitCode !== null) throw new Error("Huobao dừng khi khởi động. Xem huobao.log trong thư mục dữ liệu plugin.");
    try { const response = await fetch(`${state.origin}/api/v1/health`, { signal: AbortSignal.any([signal, AbortSignal.timeout(1500)]) }); if (response.ok && (await response.json() as { version?: string }).version === "5.0.4") { signal.throwIfAborted(); state.sessionId = crypto.randomUUID(); state.recover = true; state.retryAt = 0; state.error = ""; state.phase = "Đang chạy"; return; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  child.kill(); throw new Error("Huobao chưa sẵn sàng sau thời gian khởi động.");
}
function stop(state: State) { state.startAbort?.abort(); state.setupAbort?.abort(); state.setupChild?.kill(); state.child?.kill(); state.child = undefined; state.bridge?.stop(true); state.bridge = undefined; state.origin = undefined; state.phase = "Đã dừng"; }
process.once("exit", () => { for (const state of states.values()) stop(state); });
async function stopAndWait(state: State) {
  const children = [state.child, state.setupChild].filter((child): child is Bun.Subprocess => !!child);
  stop(state);
  await Promise.all(children.map(async child => {
    const force = setTimeout(() => { if (child.exitCode === null) child.kill("SIGKILL"); }, 15000);
    try { await child.exited; } finally { clearTimeout(force); }
  }));
}
function ensureStarted(state: State) {
  if (state.starting) return state.starting;
  if (state.child && state.child.exitCode === null) return Promise.resolve();
  const controller = new AbortController();
  state.startAbort = controller;
  state.error = "";
  state.phase = state.recover ? "Đang kết nối lại Huobao…" : "Đang mở Huobao…";
  const pending = start(state, controller.signal).catch(async cause => {
    const cancelled = controller.signal.aborted;
    await stopAndWait(state);
    if (!cancelled) {
      state.error = cause instanceof Error ? cause.message : "Không mở được Huobao.";
      state.phase = "Chưa mở được Huobao";
      state.retryAt = Date.now() + 30000;
    }
    throw cause;
  }).finally(() => { if (state.starting === pending) state.starting = undefined; });
  state.starting = pending;
  return pending;
}
export async function disposePage() { for (const state of states.values()) { state.enabled = false; await stopAndWait(state); await state.starting?.catch(() => {}); await state.installing; } }
export async function pageAction(action: string, args: Record<string, unknown>, host: Host) {
  if (isStyleLibraryAction(action)) return styleLibraryAction(action, args, host);
  let state = states.get(host.directory);
  if (!state) {
    state = { host, phase: "Chưa khởi động", error: "", models: [], settings: {} }; states.set(host.directory, state);
    const current = state;
    current.initializing = (async () => {
      current.settings = await exists(resolve(host.dataDirectory, "settings.json")) ? JSON.parse(await readFile(resolve(host.dataDirectory, "settings.json"), "utf8")) as Settings : {};
      current.installed = await resourceReady();
    })();
  }
  await state.initializing;
  state.installed = await resourceReady();
  state.host = host;
  if (action === "stop") { state.enabled = false; state.recover = false; await stopAndWait(state); await state.starting?.catch(() => {}); await state.installing; }
  if (action === "sync") {
    if (args.styleId !== undefined && (typeof args.styleId !== "string" || args.styleId && !/^[a-f0-9-]{36}$/.test(args.styleId))) throw new Error("Mã phong cách chung không hợp lệ.");
    if (args.styleId) await styleLibraryAction("styleRead", { id: args.styleId }, host);
    for (const key of ["style", "imageInstructions", "videoInstructions", "rewriteInstructions"]) if (args[key] !== undefined && (typeof args[key] !== "string" || args[key].length > (key === "style" ? 100000 : 10000))) throw new Error("Tài liệu hoặc yêu cầu từng bước vượt giới hạn. Nội dung đã lưu được giữ nguyên.");
    if (args.selected !== undefined && (!args.selected || typeof args.selected !== "object" || Array.isArray(args.selected))) throw new Error("Cấu hình mô hình không hợp lệ.");
    const selected = (args.selected || {}) as Record<string, string>;
    const models = await host.models();
    for (const [type, id] of Object.entries(selected)) if (!["text", "image", "video"].includes(type) || typeof id !== "string" || (id && !models.some(item => item.type === type && `${item.routeId ?? item.modelId}@${item.providerId}` === id))) throw new Error("Mô hình đã chọn không còn khả dụng. Hãy chọn lại trước khi lưu.");
    const settings = { style: String(args.style || ""), styleId: String(args.styleId || ""), imageInstructions: String(args.imageInstructions || ""), videoInstructions: String(args.videoInstructions || ""), rewriteInstructions: String(args.rewriteInstructions || ""), selected };
    await writeAtomic(resolve(host.dataDirectory, "settings.json"), JSON.stringify(settings));
    state.settings = settings;
    if (state.starting) await state.starting;
    if (state.child && state.child.exitCode === null) { await stopAndWait(state); await ensureStarted(state); }
  }
  if (action === "install" && !state.installing) { const current = state; current.error = ""; current.installing = install(current).catch(cause => { current.error = cause instanceof Error ? cause.message : "Không cài được Huobao."; current.phase = "Cài đặt chưa hoàn tất"; }).finally(() => { current.installing = undefined; }); }
  if (action === "start") { state.enabled = true; await ensureStarted(state); }
  if (action === "syncStyles") await syncStyles(state);
  if (action === "open" && state.child?.exitCode === null && !state.starting) {
    const current = state;
    const sessionId = current.sessionId;
    current.syncingStyles ??= syncStyles(current).catch(cause => {
      if (current.sessionId === sessionId && current.child?.exitCode === null) current.error = cause instanceof Error ? cause.message : "Chưa đồng bộ được kho phong cách Huobao.";
    }).finally(() => { current.syncingStyles = undefined; });
  }
  if (action === "open" || action === "status" && state.enabled && state.recover && Date.now() >= (state.retryAt ?? 0)) {
    if (action === "open") state.enabled = true;
    if (!state.installing) void ensureStarted(state).catch(() => {});
  }
  return { version: "5.0.4", enabled: state.enabled, sessionId: state.sessionId, phase: state.phase, error: state.error, installing: !!state.installing || !!state.starting && !state.installed, starting: !!state.starting, installed: state.installed, running: !!state.child && state.child.exitCode === null && state.phase === "Đang chạy", url: host.pageProxyBase, dataDirectory: host.dataDirectory, sharedLibrary: `plugins/huobaoDrama/${createHash("sha256").update(host.directory).digest("hex").slice(0, 24)}`, settings: state.settings };
}

function proxyState(scope: string) {
  return [...states.values()].find(state => createHash("sha256").update(state.host.directory).digest("hex").slice(0, 24) === scope);
}
export function pageProxyDirectory(scope: string) { return proxyState(scope)?.host.directory; }
export async function pageProxy(request: Request, scope: string): Promise<Response> {
  const state = proxyState(scope);
  if (!state?.origin || !state.child || state.child.exitCode !== null) return new Response("Huobao chưa chạy. Hãy quay lại MacFlow và chọn Khởi động.", { status: 503 });
  const url = new URL(request.url);
  const base = state.host.pageProxyBase;
  if (!url.pathname.startsWith(base)) return new Response("Đường dẫn Huobao không hợp lệ.", { status: 400 });
  const target = new URL(url.pathname.slice(base.length) + url.search, `${state.origin}/`);
  if (target.origin !== state.origin) return new Response("Đường dẫn Huobao không hợp lệ.", { status: 400 });
  if (target.pathname === "/api/v1/auth/status" && request.method === "GET") return Response.json({ code: 200, data: { required: false, authenticated: true } });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("authorization", `Bearer ${state.proxyToken}`);
  const response = await fetch(target, { method: request.method, headers: requestHeaders, body: request.body, signal: request.signal, redirect: "manual", duplex: "half" });
  const headers = new Headers(response.headers);
  const location = headers.get("location");
  if (location) {
    const next = new URL(location, target);
    if (next.origin !== state.origin) return new Response("Huobao trả về đường dẫn ngoài ứng dụng.", { status: 502 });
    headers.set("location", `${base}${next.pathname.slice(1)}${next.search}${next.hash}`);
  }
  if (headers.get("content-type")?.includes("text/html") && request.method !== "HEAD") {
    const html = (await response.text()).replace(/\b(src|href)="\/(?!\/)/g, `$1="${base}`).replace('baseURL:"/"', `baseURL:${JSON.stringify(base)}`);
    headers.delete("content-length"); headers.delete("content-encoding"); headers.delete("etag");
    return new Response(html, { status: response.status, headers });
  }
  return new Response(response.body, { status: response.status, headers });
}
export default { validateConfig: (config: Record<string, unknown>) => config, createTools: () => [] };
