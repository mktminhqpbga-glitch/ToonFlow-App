import type { useNodeAi, NodeMediaResult } from "@toonflow/nodes-scaffold/nodeAi";
import type { WorkspaceFiles } from "@toonflow/nodes-scaffold/workspaceFiles";

export type StudioReference = { path: string; mimeType: string; label: string };
export interface StudioContext {
  directory: string;
  files: WorkspaceFiles;
  ai: ReturnType<typeof useNodeAi>;
  references?: () => StudioReference[];
  referenceText?: () => string;
  onResult?: (results: NodeMediaResult[]) => Promise<void>;
  upload(file: File): Promise<StudioReference>;
  pickAssets(accept: string): Promise<StudioReference[]>;
  saveAsset(result: NodeMediaResult): void;
  sendCanvas(results: NodeMediaResult[]): Promise<void>;
  action(name: string, action: string, args?: Record<string, unknown>): Promise<unknown>;
}
