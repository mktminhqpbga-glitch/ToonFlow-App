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
