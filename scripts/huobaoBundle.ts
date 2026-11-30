import { existsSync, readFile } from "@toonflow/file";
import { resolve } from "node:path";

export const huobaoBundleState = "activeBundle.json";

export function parseHuobaoBundleState(raw: string) {
  const state = JSON.parse(raw);
  if (!state || typeof state.bundle !== "string" || !/^bundle-[a-zA-Z0-9]{6}$/.test(state.bundle)
    || typeof state.version !== "string" || !/^\d+\.\d+\.\d+$/.test(state.version)
    || typeof state.revision !== "string" || !/^[a-f0-9]{40}$/.test(state.revision)) {
    throw new Error("Thông tin bộ cài Huobao không hợp lệ.");
  }
  return { bundle: state.bundle as string, version: state.version as string, revision: state.revision as string };
}

export async function activeHuobaoBundle(directory: string) {
  const statePath = resolve(directory, huobaoBundleState);
  if (!existsSync(statePath)) return { path: resolve(directory, "bundle"), version: undefined };
  const state = parseHuobaoBundleState(await readFile(statePath, "utf8"));
  return { path: resolve(directory, state.bundle), version: state.version };
}
