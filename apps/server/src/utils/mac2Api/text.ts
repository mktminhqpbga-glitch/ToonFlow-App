import { dirname, join } from "node:path";
import { mkdir, readFile, readdir, unlink, writeAtomic } from "@toonflow/file";
import { createHash } from "node:crypto";
import { z } from "zod";
import conf from "@/utils/conf";
import type { Context } from "@earendil-works/pi-ai";
import { getConnection, discoverMac2Api, normalizeMac2ApiUrl } from "./connection";
import type { Mac2ApiModelCapability } from "./contract";

export const mac2ApiTextProviderId = "mac2ApiText";
export const mac2ApiTextProviderLabel = "mac2API · Văn bản";
const textModels = {
  "muse/text": { provider: "muse", label: "Muse Text" },
  "chatgpt/text": { provider: "chatgpt", label: "ChatGPT Text" },
  "gemini-web/text": { provider: "gemini-web", label: "Gemini Web Text" },
} as const;

export function selectMac2ApiTextModels(models: Mac2ApiModelCapability[]) {
  return Object.entries(textModels).flatMap(([id, spec]) =>
    models.some(model => model.id === id && model.provider === spec.provider && model.type === "text" && model.ready && model.modes?.includes("text"))
      ? [{ id, label: spec.label, reasoningEfforts: false as const }] : []);
}

export async function getMac2ApiTextProvider(fresh = false) {
  const connection = getConnection();
  if (!connection) return undefined;
  const discovery = await discoverMac2Api(connection, fresh);
  if (discovery.state !== "verified" || !discovery.capabilities) return undefined;
  return { id: mac2ApiTextProviderId, label: mac2ApiTextProviderLabel,
    apiUrl: connection.baseUrl, apiKey: connection.apiKey, protocol: "openai-completions" as const,
    models: selectMac2ApiTextModels(discovery.capabilities.models) };
}

// Consolidate only the exact same wire model, endpoint and client credential.
// A separate legacy server or custom headers may represent a different account.
export function isDuplicateMuseText(provider: unknown, modelId: string, shared = getConnection()) {
  if (!shared || modelId !== "muse/text" || !provider || typeof provider !== "object") return false;
  const value = provider as { id?: string; apiUrl?: string; apiKey?: string; protocol?: string; headers?: Record<string, unknown>; models?: { id?: string }[] };
  if (value.id !== "muse2Api" || value.protocol !== "openai-completions" || value.apiKey !== shared.apiKey ||
    (value.headers && Object.keys(value.headers).length) || !Array.isArray(value.models) || !value.models.some(model => model?.id === modelId)) return false;
  try { return normalizeMac2ApiUrl(value.apiUrl ?? "") === normalizeMac2ApiUrl(shared.baseUrl); }
  catch { return false; }
}

export function isMac2ApiChatOnly(providerId: string) {
  return providerId === mac2ApiTextProviderId || providerId === "muse2Api";
}

export function assertMac2ApiTextContext(context: Context) {
  if (context.tools?.length || context.messages.some(message => message.role === "toolResult" ||
    (Array.isArray(message.content) && message.content.some(part => part.type !== "text" && part.type !== "thinking")))) {
    throw Object.assign(new Error("Mô hình mac2API này chỉ nhận văn bản, chưa hỗ trợ gọi công cụ Agent hoặc ảnh/video tham chiếu. Hãy dùng node Văn bản và bỏ tư liệu đa phương tiện."), { status: 400 });
  }
}

// mac2API 1.x accepts ordinary OpenAI text messages. Do not send extra SDK
// parameters, tools, reasoning or attachments that the web transport cannot use.
export function mac2ApiTextPayload(body: Record<string, unknown>, model: string) {
  if (!Array.isArray(body.messages) || !body.messages.length ||
    (Array.isArray(body.tools) && body.tools.length)) throw new Error("Yêu cầu mac2API không phải chat văn bản đơn thuần.");
  const messages = body.messages.map(message => {
    if (!message || typeof message !== "object" || !["system", "developer", "user", "assistant"].includes(message.role) || message.tool_calls?.length) {
      throw new Error("mac2API chưa hỗ trợ lịch sử gọi công cụ.");
    }
    const content = typeof message.content === "string" ? message.content : Array.isArray(message.content)
      && message.content.every((part: { type?: string; text?: string }) => part?.type === "text" && typeof part.text === "string")
      ? message.content.map((part: { text: string }) => part.text).join("\n") : undefined;
    if (content === undefined) throw new Error("mac2API chỉ nhận nội dung văn bản.");
    return { role: message.role, content };
  });
  return { model, messages, stream: body.stream === true };
}

// Recoverable local receipts; only completed text is stored (no prompt or API key).
const activeTextModels = new Set<string>();
const activeTextIds = new Set<string>();
const acknowledging = new Set<string>();
const receiptRoot = () => join(dirname(conf.path), "textRequests");
const requestIdSchema = z.uuid();
const pointerSchema = z.object({ requestId: requestIdSchema, model: z.string(), revision: z.string().min(1).max(256) });
const receiptSchema = z.object({ requestId: requestIdSchema, model: z.string(), startedAt: z.number(), endedAt: z.number().optional(),
  state: z.enum(["pending", "completed", "unknown", "notSubmitted"]), text: z.string().max(8 * 1024 * 1024).optional(),
  scopeKey: z.string().regex(/^[0-9a-f]{64}$/).optional(), revision: z.string().min(1).max(256).optional() });
const historySchema = receiptSchema.omit({ text: true });
type Scope = { workspace: string; nodeId: string; revision: string };
type ScopeKey = Pick<Scope, "workspace" | "nodeId">;
function scopeKey(scope: ScopeKey) {
  return createHash("sha256").update(JSON.stringify([scope.workspace, scope.nodeId])).digest("hex");
}
function pointerPath(scope: ScopeKey, directory: string) { return join(directory, "nodes", scopeKey(scope) + ".json"); }
function historyDirectory(scope: ScopeKey, directory: string) { return join(directory, "history", scopeKey(scope)); }
function publicState(receipt: Pick<z.infer<typeof receiptSchema>, "requestId" | "state">) {
  return activeTextIds.has(receipt.requestId) ? "pending" : receipt.state === "pending" ? "unknown" : receipt.state;
}
export async function listMac2ApiTextHistory(scope: ScopeKey, directory = receiptRoot()) {
  const folder = historyDirectory(scope, directory);
  const files = await readdir(folder, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return []; throw error;
  });
  const recent = files.filter(file => file.isFile() && /^\d{13}-[0-9a-f-]{36}\.json$/i.test(file.name)).map(file => file.name).sort().reverse().slice(0, 20);
  const results = await Promise.all(recent.map(async name => {
    const raw = historySchema.parse(await readJson(join(folder, name)));
    if (raw.scopeKey !== scopeKey(scope)) throw new Error("Lịch sử văn bản không khớp workspace/node.");
    return { requestId: raw.requestId, model: raw.model, state: publicState(raw), startedAt: raw.startedAt, endedAt: raw.endedAt };
  }));
  return results;
}
export async function readMac2ApiTextHistoryResult(scope: ScopeKey, requestId: string, directory = receiptRoot()) {
  requestIdSchema.parse(requestId);
  const raw = await readJson(join(directory, requestId + ".json"));
  if (raw === null) return null;
  const receipt = receiptSchema.parse(raw);
  if (receipt.scopeKey !== scopeKey(scope) || receipt.requestId !== requestId) return null;
  const state = publicState(receipt);
  return { requestId, model: receipt.model, state, startedAt: receipt.startedAt, endedAt: receipt.endedAt,
    ...(state === "completed" && receipt.text ? { text: receipt.text } : {}) };
}
async function readJson(path: string) {
  try { return JSON.parse(await readFile(path, "utf8")) as unknown; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}
const conflict = (message: string) => Object.assign(new Error(message), { status: 409 });

export async function getMac2ApiTextRecovery(scope: ScopeKey, directory = receiptRoot()) {
  const raw = await readJson(pointerPath(scope, directory));
  if (raw === null) return null;
  const pointer = pointerSchema.parse(raw);
  const value = await readJson(join(directory, pointer.requestId + ".json"));
  const receipt = value === null ? null : receiptSchema.parse(value);
  if (receipt && (receipt.requestId !== pointer.requestId || receipt.model !== pointer.model || (receipt.scopeKey && receipt.scopeKey !== scopeKey(scope)))) throw new Error("Biên nhận văn bản không khớp.");
  const state = activeTextIds.has(pointer.requestId) ? "pending" : !receipt || receipt.state === "pending" ? "unknown"
    : receipt.state === "completed" && !receipt.text?.trim() ? "completedWithoutResult" : receipt.state;
  return { ...pointer, state, startedAt: receipt?.startedAt, endedAt: receipt?.endedAt,
    ...(state === "completed" ? { text: receipt?.text } : {}) };
}

// The acknowledgement only releases the node pointer; the receipt remains on disk.
export async function acknowledgeMac2ApiTextRecovery(scope: ScopeKey, requestId: string, directory = receiptRoot()) {
  requestIdSchema.parse(requestId);
  const path = pointerPath(scope, directory);
  if (acknowledging.has(path)) throw conflict("Đang xử lý biên nhận văn bản.");
  acknowledging.add(path);
  try {
    const current = await getMac2ApiTextRecovery(scope, directory);
    if (!current || current.requestId !== requestId) throw conflict("Biên nhận đã thay đổi. Tải lại trạng thái.");
    if (current.state === "pending") throw conflict("AI vẫn đang xử lý; chưa thể đóng biên nhận.");
    await unlink(path);
  } finally { acknowledging.delete(path); }
}

export function hasActiveMac2ApiTextRequests() { return activeTextIds.size > 0; }

export async function beginMac2ApiTextRequest(requestId: string, model: string, directory = receiptRoot(), scope?: Scope) {
  requestIdSchema.parse(requestId);
  if (activeTextModels.has(model) || activeTextIds.has(requestId)) throw conflict("Model đang xử lý yêu cầu văn bản khác; chưa gửi yêu cầu mới.");
  activeTextModels.add(model);
  activeTextIds.add(requestId);
  const path = join(directory, requestId + ".json");
  const receipt = { requestId, model, startedAt: Date.now(), ...(scope ? { scopeKey: scopeKey(scope), revision: scope.revision } : {}) };
  const historyFile = scope ? join(historyDirectory(scope, directory), `${receipt.startedAt}-${requestId}.json`) : undefined;
  let createdReceipt = false;
  let createdHistory = false;
  async function storeFinal(state: "completed" | "unknown" | "notSubmitted", text?: string) {
    const final = { ...receipt, state, endedAt: Date.now() };
    await writeAtomic(path, JSON.stringify({ ...final, ...(state === "completed" && scope ? { text } : {}) }), { mode: 0o600 });
    if (historyFile && createdHistory) await writeAtomic(historyFile, JSON.stringify(final), { mode: 0o600 }).catch(() => console.error("Không cập nhật được chỉ mục lịch sử văn bản."));
  }
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeAtomic(path, JSON.stringify({ ...receipt, state: "pending" }), { exclusive: true, mode: 0o600 });
    createdReceipt = true;
    if (scope) {
      await mkdir(join(directory, "nodes"), { recursive: true, mode: 0o700 });
      const pointer = pointerPath(scope, directory);
      if (acknowledging.has(pointer)) throw conflict("Đang đóng biên nhận cũ; chưa gửi yêu cầu mới.");
      await writeAtomic(pointer, JSON.stringify(pointerSchema.parse({ requestId, model, revision: scope.revision })), { exclusive: true, mode: 0o600 });
      await mkdir(historyDirectory(scope, directory), { recursive: true, mode: 0o700 });
      await writeAtomic(historyFile!, JSON.stringify({ ...receipt, state: "pending" }), { exclusive: true, mode: 0o600 });
      createdHistory = true;
    }
  } catch (error) {
    if (createdReceipt) await storeFinal("notSubmitted").catch(() => {});
    activeTextIds.delete(requestId);
    activeTextModels.delete(model);
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw conflict("Mã yêu cầu đã tồn tại hoặc node còn biên nhận cũ. Không gửi lại; kiểm tra kết quả cũ.");
    throw error;
  }
  let finished = false;
  return async (state: "completed" | "unknown" | "notSubmitted", text?: string) => {
    if (finished) return;
    finished = true;
    try {
      if (state === "completed" && scope && (!text?.trim() || Buffer.byteLength(text, "utf8") > 8 * 1024 * 1024)) {
        await storeFinal("unknown");
        throw new Error("Văn bản kết quả rỗng hoặc vượt 8 MiB; không lưu kết quả chưa xác minh.");
      }
      await storeFinal(state, text);
    } finally { activeTextIds.delete(requestId); activeTextModels.delete(model); }
  };
}

export function mac2ApiTextHttpError(status: number) {
  const messages: Record<number, string> = {
    400: "Yêu cầu không tương thích với model", 401: "Khóa kết nối không hợp lệ", 403: "Không có quyền sử dụng model",
    404: "Model hoặc endpoint không tồn tại", 409: "Model đang bận hoặc yêu cầu đã tồn tại", 429: "Đã chạm hạn mức hoặc model đang bận",
    502: "mac2API không nhận được kết quả hợp lệ từ AI", 503: "Dịch vụ AI chưa sẵn sàng", 504: "Hết thời gian chờ AI",
  };
  return `mac2API HTTP ${status}: ${messages[status] ?? "Yêu cầu không thành công"}. Kiểm tra trạng thái trước khi gửi lại.`;
}
