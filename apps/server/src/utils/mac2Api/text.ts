import { dirname, join } from "node:path";
import { mkdir, writeAtomic } from "@toonflow/file";
import conf from "@/utils/conf";
import type { Context } from "@earendil-works/pi-ai";
import { getConnection, discoverMac2Api } from "./connection";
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

// A local request receipt prevents replay of the same ID across restarts.
// It stores no prompt, credentials or generated content. Unknown is not failed.
const activeTextModels = new Set<string>();
export async function beginMac2ApiTextRequest(requestId: string, model: string, directory = join(dirname(conf.path), "textRequests")) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)) throw new Error("Mã yêu cầu văn bản không hợp lệ.");
  if (activeTextModels.has(model)) throw Object.assign(new Error("Model đang xử lý yêu cầu văn bản khác; chưa gửi yêu cầu mới."), { status: 409 });
  activeTextModels.add(model);
  const path = join(directory, requestId + ".json");
  const receipt = { requestId, model, startedAt: Date.now() };
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeAtomic(path, JSON.stringify({ ...receipt, state: "pending" }), { exclusive: true, mode: 0o600 });
  } catch (error) {
    activeTextModels.delete(model);
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw Object.assign(new Error("Mã yêu cầu đã tồn tại. Không gửi lại; kiểm tra kết quả cũ."), { status: 409 });
    throw error;
  }
  let finished = false;
  return async (state: "completed" | "unknown" | "notSubmitted") => {
    if (finished) return;
    finished = true;
    try { await writeAtomic(path, JSON.stringify({ ...receipt, state, endedAt: Date.now() }), { mode: 0o600 }); }
    finally { activeTextModels.delete(model); }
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
