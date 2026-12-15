import type { StudioReference } from "./studioContext";

export type PromptDraft = { title: string; prompt: string; references: StudioReference[]; replaceReferences: boolean };
export type PromptTransfer = PromptDraft & { id: string; directory: string; kind: "image" | "video" };
const key = (directory: string, kind: string) => `toonflow:promptTransfer:${JSON.stringify([directory, kind])}`;
export function queuePrompt(directory: string, kind: PromptTransfer["kind"], draft: PromptDraft) {
  if (!directory || !draft.prompt.trim() || draft.prompt.length > 200000) throw new Error("Hãy chọn dự án và nhập prompt không quá 200.000 ký tự.");
  const transfer: PromptTransfer = { ...draft, id: crypto.randomUUID(), directory, kind };
  sessionStorage.setItem(key(directory, kind), JSON.stringify(transfer));
  return transfer;
}
export function pendingPrompt(directory: string, kind: PromptTransfer["kind"]): PromptTransfer | undefined {
  const raw = sessionStorage.getItem(key(directory, kind));
  if (!raw) return;
  const value = JSON.parse(raw) as PromptTransfer;
  if (value.directory !== directory || value.kind !== kind || typeof value.id !== "string" || typeof value.prompt !== "string" || value.prompt.length > 200000 || !Array.isArray(value.references) || value.references.length > 16 || value.references.some(item => !item || typeof item.path !== "string" || typeof item.mimeType !== "string" || typeof item.label !== "string")) throw new Error("Prompt chuyển từ thư viện không hợp lệ.");
  return value;
}
export function finishPrompt(transfer: PromptTransfer) { if (pendingPrompt(transfer.directory, transfer.kind)?.id === transfer.id) sessionStorage.removeItem(key(transfer.directory, transfer.kind)); }
