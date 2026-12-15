import type { BuildInfo } from "./shared";

// Embedded by the build script, independent of changes to Git or files after startup.
const runningBuild = (() => {
  try {
    const value = JSON.parse(process.env.TOONFLOW_BUILD_INFO || "null") as BuildInfo | null;
    if (!value || typeof value.id !== "string" || !/^[a-f0-9-]{36}$/.test(value.id) || typeof value.commit !== "string" || value.commit && !/^[a-f0-9]{40}$/.test(value.commit) || !Number.isFinite(value.builtAt) || typeof value.localChanges !== "boolean" || typeof value.branch !== "string" || value.sourceCommit !== undefined && !/^[a-f0-9]{40}$/.test(value.sourceCommit)) return null;
    return Object.freeze(value);
  } catch { return null; }
})();
export function getRunningBuild() { return runningBuild; }
