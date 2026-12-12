import { resolve } from "node:path";
import { access, mkdir, open, readdir, realpath, rm } from "@toonflow/file";
import { alive, command, directoryBytes, jsonFile, repositories, saveJson, updateRoot, within, operationLock } from "./shared";
import type { ActiveVersion, Candidate, UpdateJob, UpdateSource } from "./shared";
import { getRunningBuild } from "./buildInfo";
import { readUpdateLog } from "./log";

function paths(dataDirectory: string) {
  const directory = process.env.TOONFLOW_APP_DIRECTORY || resolve(import.meta.dirname, "../../../../..");
  return { directory, root: updateRoot(dataDirectory) };
}
export async function updateStatus(dataDirectory: string, desktop: boolean) {
  const { directory, root } = paths(dataDirectory);
  let supported = !desktop && !!Bun.which("git");
  let currentCommit = ""; let branch = "main";
  try { currentCommit = await command(["git", "rev-parse", "HEAD"], directory); branch = await command(["git", "branch", "--show-current"], directory) || "main"; } catch { supported = false; }
  const options = await jsonFile(resolve(root, "options.json"), { branch });
  const job = await jsonFile<UpdateJob | null>(resolve(root, "job.json"), null);
  const active = await jsonFile<ActiveVersion | null>(resolve(root, "active.json"), null);
  const manager = await jsonFile<{ pid?: number }>(resolve(root, "manager.json"), {});
  const localChanges = supported && !!(await command(["git", "status", "--porcelain"], directory));
  const runningBuild = getRunningBuild();
  const appliedCommit = runningBuild?.commit || currentCommit;
  const sources = { official: await jsonFile<Candidate | null>(resolve(root, "official.json"), null), custom: await jsonFile<Candidate | null>(resolve(root, "custom.json"), null) };
  for (const source of Object.values(sources)) {
    if (!source) continue;
    source.available = source.commit !== appliedCommit;
    if (source.available && supported) try { await command(["git", "merge-base", "--is-ancestor", source.commit, appliedCommit], directory); source.available = false; } catch { /* Not included in this running build. */ }
  }
  return { supported, managed: process.env.TOONFLOW_UPDATE_MANAGED === "1" && alive(manager.pid), reason: supported ? "" : "Cập nhật mã nguồn cần bản server chạy từ Git và có Git/Bun trên máy. Bản desktop đóng gói dùng trình cập nhật gói cài đặt bên dưới.", currentCommit, runningBuild, localChanges, branch: options.branch, directory, dataDirectory, updateDirectory: root, active, job, sources };
}
export async function updateLog(dataDirectory: string) {
  const { root } = paths(dataDirectory);
  const job = await jsonFile<UpdateJob | null>(resolve(root, "job.json"), null);
  return { id: job?.id, ...await readUpdateLog(root, job?.id) };
}
export async function checkSource(dataDirectory: string, source: UpdateSource, branch?: string) {
  const { directory, root } = paths(dataDirectory);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const currentCommit = await command(["git", "rev-parse", "HEAD"], directory);
  const options = await jsonFile(resolve(root, "options.json"), { branch: await command(["git", "branch", "--show-current"], directory) || "main" });
  const selectedBranch = branch ?? options.branch;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,179}$/.test(selectedBranch)) throw new Error("Tên nhánh không hợp lệ.");
  await command(["git", "check-ref-format", "--branch", selectedBranch], directory);
  const repository = repositories[source]; let ref: string; let version = "";
  if (source === "official") {
    const response = await fetch(`https://github.com/${repository}/releases/latest`, { signal: AbortSignal.timeout(30000), redirect: "follow" });
    if (!response.ok) throw new Error(`Không kiểm tra được phiên bản tác giả: HTTP ${response.status}.`);
    const tag = new URL(response.url).pathname.split("/").at(-1)!;
    await response.body?.cancel();
    if (!/^v?\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(tag)) throw new Error("Nguồn tác giả chưa có bản phát hành hợp lệ.");
    ref = `refs/tags/${tag}`; version = tag.replace(/^v/, "");
  } else { ref = `refs/heads/${selectedBranch}`; }
  const remote = `https://github.com/${repository}.git`;
  const lines = (await command(["git", "ls-remote", remote, ref, `${ref}^{}`], directory)).split("\n");
  const match = lines.find(line => line.endsWith(`${ref}^{}`)) || lines.find(line => line.endsWith(`\t${ref}`));
  const commit = match?.split(/\s/)[0];
  if (!commit || !/^[a-f0-9]{40}$/.test(commit)) throw new Error("Không tìm thấy nhánh hoặc phiên bản đã chọn trên GitHub.");
  const appliedCommit = getRunningBuild()?.commit || currentCommit;
  let available = commit !== appliedCommit;
  if (available) try { await command(["git", "merge-base", "--is-ancestor", commit, appliedCommit], directory); available = false; } catch { /* A remote commit may not have been downloaded yet. */ }
  let changes: string[] = [];
  try { changes = (await command(["git", "log", "--format=%h %s", "-12", `HEAD..${commit}`], directory)).split("\n").filter(Boolean); } catch { /* Full changes are written to the installation log after fetch. */ }
  const candidate: Candidate = { source, repository, ref, version, branch: selectedBranch, commit, currentCommit, available, checkedAt: Date.now(), changes };
  await saveJson(resolve(root, `${source}.json`), candidate);
  await saveJson(resolve(root, "options.json"), { branch: selectedBranch });
  return candidate;
}
export async function beginUpdate(dataDirectory: string, source: UpdateSource, commit: string, version: string, workerOverride?: string) {
  const { directory, root } = paths(dataDirectory);
  if (process.env.TOONFLOW_UPDATE_MANAGED !== "1") throw new Error("Hãy khởi động server bằng bun run start:server để bật tự khởi động lại và khôi phục.");
  const manager = await jsonFile<{ pid?: number }>(resolve(root, "manager.json"), {});
  if (!alive(manager.pid)) throw new Error("Trình quản lý server đã dừng. Hãy khởi động lại bằng bun run start:server trước khi cập nhật.");
  if ((await jsonFile<UpdateJob | null>(resolve(root, "job.json"), null))?.running) throw new Error("Một bản cập nhật vẫn đang được xử lý hoặc khôi phục.");
  const candidate = await jsonFile<Candidate | null>(resolve(root, `${source}.json`), null);
  if (!candidate?.available || candidate.commit !== commit || Date.now() - candidate.checkedAt > 3600000) throw new Error("Kết quả kiểm tra đã thay đổi hoặc hết hạn. Hãy kiểm tra lại trước khi cập nhật.");
  if (await command(["git", "rev-parse", "HEAD"], directory) !== candidate.currentCommit) throw new Error("Mã đang chạy đã thay đổi. Hãy kiểm tra cập nhật lại.");
  await mkdir(root, { recursive: true, mode: 0o700 });
  const lock = await operationLock(root);
  await lock.close();
  const id = crypto.randomUUID();
  const now = Date.now();
  const job: UpdateJob = { id, source, candidate, phase: "Đang chuẩn bị tải mã nguồn", step: "backupSource", running: true, previous: directory, stage: resolve(root, "versions", id), dataDirectory, root, port: Number(process.env.TOONFLOW_SERVER_PORT || 3000), version: candidate.version || version, startedAt: now, phaseStartedAt: now, updatedAt: now };
  try {
    const worker = workerOverride || resolve(directory, "build/server/updateProcess.js"); await access(worker);
    await saveJson(resolve(root, "job.json"), job);
    const log = await open(resolve(root, `${id}.log`), "a", 0o600);
    try {
      const child = Bun.spawn([process.execPath, worker, "update", root], { cwd: directory, env: { ...process.env, TOONFLOW_UPDATE_ROOT: root }, stdout: log.fd, stderr: log.fd, stdin: "ignore", detached: true });
      await saveJson(resolve(root, "worker.json"), { id: job.id, pid: child.pid });
      await saveJson(resolve(root, "operation.lock"), { pid: child.pid });
      child.unref();
    } finally { await log.close(); }
  } catch (cause) {
    job.running = false; job.finishedAt = Date.now(); job.phase = "Chưa khởi động được tiến trình cập nhật"; job.error = cause instanceof Error ? cause.message : String(cause);
    await saveJson(resolve(root, "job.json"), job);
    await rm(resolve(root, "operation.lock"), { force: true });
    throw cause;
  }
  return job;
}
export async function cleanupEntries(dataDirectory: string) {
  const { directory, root } = paths(dataDirectory);
  const active = await jsonFile<ActiveVersion>(resolve(root, "active.json"), { directory, version: "", bootId: "" });
  const job = await jsonFile<UpdateJob | null>(resolve(root, "job.json"), null);
  const entries = [];
  for (const type of ["versions", "snapshots"] as const) {
    const folder = resolve(root, type);
    for (const entry of await readdir(folder, { withFileTypes: true }).catch((cause: NodeJS.ErrnoException) => { if (cause.code === "ENOENT") return []; throw cause; })) {
      if (!entry.isDirectory() || !/^[a-f0-9-]{36}$/.test(entry.name)) continue;
      const path = resolve(folder, entry.name);
      const protectedEntry = type === "versions" ? [directory, active.directory, active.previous, job?.running ? job.stage : undefined].includes(path) : active.snapshot === entry.name || job?.id === entry.name && (job.running || job.snapshotComplete && !job.rollback && !!job.error);
      entries.push({ id: `${type}:${entry.name}`, type, path, bytes: await directoryBytes(path), protected: !!protectedEntry });
    }
  }
  return entries;
}
export async function cleanupEntry(dataDirectory: string, id: string, confirmation: string) {
  if (confirmation !== `XÓA ${id}`) throw new Error("Hãy xác nhận đúng mục cần xóa.");
  const { root } = paths(dataDirectory);
  if ((await jsonFile<UpdateJob | null>(resolve(root, "job.json"), null))?.running) throw new Error("Hãy chờ cập nhật hoặc khôi phục hoàn tất trước khi dọn bản cũ.");
  await mkdir(root, { recursive: true, mode: 0o700 });
  const lock = await operationLock(root);
  try {
    const entry = (await cleanupEntries(dataDirectory)).find(item => item.id === id);
    if (!entry || entry.protected || !within(root, entry.path) || !within(await realpath(root), await realpath(entry.path))) throw new Error("Không được xóa bản đang chạy hoặc bản được giữ để khôi phục.");
    await rm(entry.path, { recursive: true });
  } finally { await lock.close(); await rm(resolve(root, "operation.lock"), { force: true }); }
}
