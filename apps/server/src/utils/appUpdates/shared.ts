import { createHash } from "node:crypto";
import { dirname, resolve, relative, isAbsolute } from "node:path";
import { readFile, writeAtomic, mkdir, lstat, readdir, open, rm } from "@toonflow/file";

export type UpdateSource = "official" | "custom";
export type Candidate = { source: UpdateSource; repository: string; ref: string; commit: string; currentCommit: string; version: string; branch: string; available: boolean; checkedAt: number; changes: string[] };
export type BuildInfo = { id: string; commit: string; sourceCommit?: string; branch: string; builtAt: number; localChanges: boolean };
export type UpdateStep = "backupSource" | "downloadSource" | "mergeSource" | "dependencies" | "buildApplication" | "buildPlugins" | "prepareSwitch" | "backupData" | "activate" | "verify" | "complete" | "rollback";
export type UpdateJob = { id: string; phase: string; running: boolean; source: UpdateSource; candidate: Candidate; previous: string; stage: string; dataDirectory: string; root: string; port: number; version: string; sourceBackup?: string; localChanges?: boolean; workerPid?: number; error?: string; rollback?: boolean; snapshotComplete?: boolean; switching?: boolean; handoff?: boolean; bootId?: string; updatedAt: number; startedAt?: number; phaseStartedAt?: number; finishedAt?: number; step?: UpdateStep; currentCommand?: string; mergedCommit?: string; build?: BuildInfo; waitingFor?: { media: number; requests: number; legacy: boolean } };
export type ActiveVersion = { directory: string; version: string; bootId: string; previous?: string; snapshot?: string; build?: BuildInfo };
export const repositories = { official: "HBAI-Ltd/Toonflow-app", custom: "mktminhqpbga-glitch/ToonFlow-App" };
export function updateRoot(dataDirectory: string) { return process.env.TOONFLOW_UPDATE_ROOT || resolve(dirname(dataDirectory), ".toonflowUpdates", createHash("sha256").update(resolve(dataDirectory)).digest("hex").slice(0, 16)); }
export async function jsonFile<T>(path: string, fallback: T): Promise<T> {
  try { return JSON.parse(await readFile(path, "utf8")) as T; }
  catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return fallback; throw cause; }
}
export async function saveJson(path: string, value: unknown) { await mkdir(dirname(path), { recursive: true, mode: 0o700 }); await writeAtomic(path, JSON.stringify(value, null, 2), { mode: 0o600 }); }
export function alive(pid?: number) { if (!pid || !Number.isInteger(pid) || pid <= 1) return false; try { process.kill(pid, 0); return true; } catch { return false; } }
export async function operationLock(root: string) {
  const path = resolve(root, "operation.lock");
  let handle;
  try { handle = await open(path, "wx", 0o600); }
  catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== "EEXIST") throw cause;
    const owner = await jsonFile<{ pid?: number }>(path, {});
    if (!owner.pid || alive(owner.pid)) throw new Error("Một thao tác cập nhật hoặc dọn dẹp đang chạy.");
    await rm(path);
    handle = await open(path, "wx", 0o600);
  }
  await handle.writeFile(JSON.stringify({ pid: process.pid }));
  return handle;
}
export function within(root: string, path: string) { const result = relative(resolve(root), resolve(path)); return result !== "" && !result.startsWith("..") && !isAbsolute(result); }
export async function command(args: string[], cwd: string, env = process.env, trim = true) {
  const child = Bun.spawn(args, { cwd, env: { ...env, GIT_TERMINAL_PROMPT: "0" }, stdout: "pipe", stderr: "pipe" });
  const [output, errors, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  if (code !== 0) throw new Error(`${args[0]}: ${errors.slice(-2000) || output.slice(-2000)}`);
  return trim ? output.trim() : output;
}
export async function directoryBytes(path: string): Promise<number> {
  let total = 0;
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const target = resolve(path, entry.name);
    if (entry.isSymbolicLink()) continue;
    total += entry.isDirectory() ? await directoryBytes(target) : (await lstat(target)).size;
  }
  return total;
}
