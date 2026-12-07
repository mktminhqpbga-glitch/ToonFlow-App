import type { useNodeAi, NodeMediaResult, NodeVideoResult } from "@toonflow/nodes-scaffold/nodeAi";
import type { WorkspaceFiles } from "@toonflow/nodes-scaffold/workspaceFiles";
import type { PromptDraft } from "./promptTransfer";

export type StudioReference = { path: string; mimeType: string; label: string };
export type StudioStyle = { id: string; name: string; text: string; revision: string; updatedAt: number };
export type StudioStyleSummary = Omit<StudioStyle, "text"> & { preview: string };
export interface StudioContext {
  directory: string;
  files: WorkspaceFiles;
  ai: ReturnType<typeof useNodeAi>;
  references?: () => StudioReference[];
  referenceText?: () => string;
  onResult?: (results: NodeMediaResult[]) => Promise<void>;
  upload(file: File): Promise<StudioReference>;
  pickAssets(accept: string, multiple?: boolean): Promise<StudioReference[]>;
  canvasId?: string;
  getCanvasImages?(): Promise<StudioReference[]>;
  addRetakeToCanvas?(result: NodeVideoResult, jobId: string): Promise<void>;
  openRetakeCanvas?(jobId: string): Promise<void>;
  saveAsset(result: NodeMediaResult): void;
  sendCanvas(results: NodeMediaResult[]): Promise<void>;
  action(name: string, action: string, args?: Record<string, unknown>): Promise<unknown>;
  openStudio?(kind: "image" | "video", draft: PromptDraft): Promise<void>;
  createPromptCanvas?(draft: PromptDraft): Promise<void>;
  openSettings?(panel: string): void;
  openPromptLibrary?(): Promise<void>;
}
