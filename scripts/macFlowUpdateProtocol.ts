export const macFlowRepository = "https://github.com/mktminhqpbga-glitch/ToonFlow-App";
export const macFlowBranch = "feat/macflow-media-studios";
export const macFlowReleaseBranch = "release/macflow";
export const macFlowCustomizationBranch = "001-huobao-task-context";
export const updateChannel = "macFlowUpdate";
export const updatePath = "/api/macFlowUpdate";

export type UpdateSnapshot = {
  current: string;
  sourceRepository?: string;
  sourceBranch?: string;
  sourceLocked?: boolean;
  disabledReason?: string;
  commitsBehind?: number;
  changes?: string[];
  latest?: string;
  currentVersion?: string;
  latestVersion?: string;
  releaseNotes?: string;
  automatic: boolean;
  phase: "idle" | "checking" | "available" | "building" | "waiting" | "restarting" | "error";
  message?: string;
};

export type UpdateAction = { type: "check" | "install" | "checkInstall" } | { type: "automatic"; enabled: boolean } | { type: "branch"; branch: string };
export type UpdateFromServer = UpdateAction | { type: "ready" } | { type: "drain"; id: string; ready: boolean };
export type UpdateFromLauncher = { type: "snapshot"; snapshot: UpdateSnapshot } | { type: "drain"; id: string; automatic: boolean };

export function isValidUpdateBranch(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,149}$/.test(value)
    && !value.includes("..") && !value.includes("//")
    && value.split("/").every(part => !!part && !part.startsWith(".") && !part.endsWith(".") && !part.endsWith(".lock"));
}
