import { resolve, delimiter, dirname } from "node:path";
import { spawn } from "node:child_process";
import { cp, mkdir, open, rename, rm, statfs, stat, access } from "@toonflow/file";
import { alive, command, directoryBytes, jsonFile, saveJson, within } from "./shared";
import type { ActiveVersion, BuildInfo, UpdateJob, UpdateStep } from "./shared";
import { snapshotSource, applySourceSnapshot, sourceUnchanged } from "./sourceSnapshot";

const mode = process.argv[2];
const root = resolve(process.argv[3]!);
const delay = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
const jobPath = resolve(root, "job.json");
async function change(job: UpdateJob, phase: string, step?: UpdateStep) {
  const now = Date.now();
  job.startedAt ??= job.updatedAt;
  if (job.phase !== phase || !job.phaseStartedAt) { job.phaseStartedAt = now; console.log(`[${new Date(now).toISOString()}] ${phase}`); }
  if (step) job.step = step;
  job.phase = phase; job.updatedAt = now;
  if (!job.running) job.finishedAt ??= now;
  await saveJson(jobPath, job);
}
async function runCommand(job: UpdateJob, args: string[], cwd: string, env = process.env) {
  job.currentCommand = args.map((value, index) => index === 0 && value === process.execPath ? "bun" : value).join(" ");
  console.log(`[${new Date().toISOString()}] ${job.currentCommand}`);
  await change(job, job.phase);
  // Inherit the worker's transaction log so output appears immediately, without buffering a full build in RAM.
  const child = Bun.spawn(args, { cwd, env: { ...env, GIT_TERMINAL_PROMPT: "0" }, stdin: "ignore", stdout: "inherit", stderr: "inherit" });
  const code = await child.exited;
  if (code !== 0) throw new Error(`Lệnh cập nhật thất bại (mã ${code}). Mở nhật ký để xem chi tiết.`);
  job.currentCommand = undefined;
  await change(job, job.phase);
}
async function runtime() { return jsonFile<{ pid?: number; bootId?: string }>(resolve(root, "runtime.json"), {}); }
async function stopServer() {
  const running = await runtime();
  if (!alive(running.pid)) return;
  await saveJson(resolve(root, "stop.json"), { bootId: running.bootId });
  for (let count = 0; count < 180 && alive(running.pid); count++) await delay(250);
  if (alive(running.pid)) throw new Error("Server cũ chưa dừng; chưa thay đổi dữ liệu.");
}
async function waitHealthy(job: UpdateJob, bootId: string, expectedBuild?: BuildInfo) {
  for (let count = 0; count < 180; count++) {
    try {
      const response = await fetch(`http://127.0.0.1:${job.port}/api/appUpdates/health`, { signal: AbortSignal.timeout(1500) });
      const value = await response.json() as { data?: { bootId?: string; build?: BuildInfo } };
      if (response.ok && value.data?.bootId === bootId && (!expectedBuild || value.data.build?.id === expectedBuild.id && value.data.build.commit === expectedBuild.commit && value.data.build.sourceCommit === expectedBuild.sourceCommit)) return;
    } catch { /* The supervisor may still be starting the new process. */ }
    await delay(500);
  }
  throw new Error("Server chưa phản hồi đúng lần khởi động và bản build đã chuẩn bị.");
}
async function waitIdle(job: UpdateJob) {
  for (let count = 0; ; count++) {
    const response = await fetch(`http://127.0.0.1:${job.port}/api/appUpdates/health`, { signal: AbortSignal.timeout(5000) });
    const health = await response.json() as { data?: { activeMedia?: number; activeRequests?: number; drainVersion?: number } };
    if (!response.ok || !health.data) throw new Error("Không đọc được trạng thái tác vụ của server hiện tại.");
    const { activeMedia, activeRequests, drainVersion } = health.data;
    if (!Number.isSafeInteger(activeMedia) || activeMedia! < 0 || !Number.isSafeInteger(activeRequests) || activeRequests! < 0) throw new Error("Server chưa trả bộ đếm tác vụ hợp lệ. Bản cập nhật chưa được áp dụng.");
    if (activeMedia === 0 && activeRequests === 0) { job.waitingFor = undefined; await change(job, job.phase); return; }
    const waitingFor = { media: activeMedia!, requests: activeRequests!, legacy: drainVersion !== 2 };
    if (JSON.stringify(job.waitingFor) !== JSON.stringify(waitingFor)) {
      job.waitingFor = waitingFor;
      await change(job, waitingFor.legacy ? "Server cũ đang đếm cả kết nối nền. Nếu không có tác vụ, hãy đóng các tab Toonflow và giữ server chạy để tiếp tục." : job.phase);
    }
    if (count % 10 === 0) console.log(`[${new Date().toISOString()}] Chờ ${activeMedia} tác vụ media và ${activeRequests} ${waitingFor.legacy ? "kết nối trên server cũ" : "yêu cầu ghi dữ liệu"}.`);
    if (count >= 1800) throw new Error("Vẫn còn tác vụ đang chạy. Bản cập nhật chưa được áp dụng; hãy cập nhật lại sau khi hoàn tất tác vụ.");
    await delay(1000);
  }
}
async function rollback(job: UpdateJob, verify = true) {
  await change(job, "Đang khôi phục phiên bản trước", "rollback");
  await saveJson(resolve(root, "hold.json"), { hold: true });
  await stopServer();
  if (job.snapshotComplete) {
    const snapshot = resolve(root, "snapshots", job.id);
    const failed = resolve(snapshot, `failedData${Date.now()}`);
    try { await access(job.dataDirectory); await rename(job.dataDirectory, failed); } catch (cause) { if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause; }
    await cp(resolve(snapshot, "data"), job.dataDirectory, { recursive: true, dereference: false, force: false, errorOnExist: true });
  }
  const saved = await jsonFile<ActiveVersion | null>(resolve(root, "snapshots", job.id, "active.json"), null);
  const active = saved ?? { directory: job.previous, version: process.env.appVersion || "2.0.12", bootId: crypto.randomUUID() };
  active.bootId = crypto.randomUUID();
  await saveJson(resolve(root, "active.json"), active);
  await saveJson(resolve(root, "hold.json"), { hold: false });
  if (verify) await waitHealthy(job, active.bootId, active.build);
  job.rollback = true;
}
async function install() {
  const job = await jsonFile<UpdateJob | null>(jobPath, null);
  if (!job || !within(root, job.stage) || job.root !== root || job.running !== true) throw new Error("Không tìm thấy giao dịch cập nhật hợp lệ.");
  job.workerPid = process.pid;
  let switching = false;
  try {
    await change(job, "Đang sao lưu mã nguồn và thay đổi cục bộ", "backupSource");
    const sourceSnapshot = await snapshotSource(job.previous, resolve(root, "sources", job.id), job.candidate.currentCommit);
    job.localChanges = sourceSnapshot.localChanges;
    if (job.localChanges) job.sourceBackup = sourceSnapshot.directory;
    await change(job, "Đang tải mã nguồn", "downloadSource");
    await mkdir(dirname(job.stage), { recursive: true, mode: 0o700 });
    await runCommand(job, ["git", "clone", "--no-hardlinks", "--no-checkout", job.previous, job.stage], root);
    // A clone of an already managed version inherits this branch. Reset only the fresh staging clone.
    await runCommand(job, ["git", "checkout", "-B", "toonflowManaged", job.candidate.currentCommit], job.stage);
    if (job.localChanges) { await change(job, "Đang giữ các sửa đổi cục bộ trong bản cập nhật riêng"); await applySourceSnapshot(job.stage, sourceSnapshot); }
    const remote = `https://github.com/${job.candidate.repository}.git`;
    await runCommand(job, ["git", "fetch", "--no-tags", remote, `${job.candidate.ref}:refs/toonflow/incoming`], job.stage);
    if (await command(["git", "rev-parse", "refs/toonflow/incoming^{commit}"], job.stage) !== job.candidate.commit) throw new Error("Nguồn cập nhật đã đổi sau khi kiểm tra. Hãy kiểm tra lại.");
    await change(job, job.source === "official" ? "Đang kiểm tra tương thích với bản tác giả" : "Đang ghép các thay đổi từ repo tùy chỉnh", "mergeSource");
    try { await runCommand(job, ["git", "-c", "core.hooksPath=/dev/null", "-c", "user.name=Toonflow Updater", "-c", "user.email=updater@localhost", "merge", "--no-edit", "--no-ff", "refs/toonflow/incoming"], job.stage); }
    catch (cause) {
      const conflicts = await command(["git", "diff", "--name-only", "--diff-filter=U"], job.stage);
      throw new Error(`${conflicts ? `Bản cập nhật xung đột tại: ${conflicts}.` : `Không ghép được mã nguồn: ${cause instanceof Error ? cause.message : String(cause)}`} Bản đang dùng và bản sao thay đổi cục bộ được giữ nguyên; chưa áp dụng cập nhật.`);
    }
    if (job.source === "custom") {
      const metadata = await jsonFile<{ version?: string }>(resolve(job.stage, "appVersion.json"), {});
      if (metadata.version && /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(metadata.version)) job.version = metadata.version;
    }
    await command(["git", "remote", "set-url", "origin", "https://github.com/mktminhqpbga-glitch/ToonFlow-App.git"], job.stage);
    console.log(await command(["git", "log", "--oneline", `${job.candidate.currentCommit}..HEAD`], job.stage));
    job.mergedCommit = await command(["git", "rev-parse", "HEAD"], job.stage);
    const env = { ...process.env, PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH || ""}`, appVersion: job.version, TOONFLOW_UPDATE_SOURCE_COMMIT: job.candidate.commit };
    await change(job, "Đang cài thư viện cho phiên bản mới", "dependencies");
    await runCommand(job, [process.execPath, "install", "--frozen-lockfile"], job.stage, env);
    await change(job, "Đang biên dịch ứng dụng; xem nhật ký để biết phần đang chạy", "buildApplication");
    await runCommand(job, [process.execPath, "run", "build:server"], job.stage, env);
    job.build = await jsonFile<BuildInfo | undefined>(resolve(job.stage, "build/server/buildInfo.json"), undefined);
    if (!job.build?.id || job.build.commit !== job.mergedCommit || job.build.sourceCommit !== job.candidate.commit) throw new Error("Thông tin bản build không khớp mã nguồn đã ghép. Bản đang chạy được giữ nguyên.");
    await change(job, "Đang biên dịch bốn plugin tích hợp", "buildPlugins");
    await runCommand(job, [process.execPath, "plugins/build.ts"], job.stage, env);
    for (const path of ["build/server/index.js", "build/server/updateProcess.js", "build/web/index.html", "plugins/dist/huobaoDrama.umd.js"]) await access(resolve(job.stage, path));
    const snapshot = resolve(root, "snapshots", job.id);
    await mkdir(snapshot, { recursive: true, mode: 0o700 });
    const required = await directoryBytes(job.dataDirectory);
    if ((await stat(job.dataDirectory)).dev !== (await stat(root)).dev) throw new Error("Thư mục quản lý cập nhật và dữ liệu phải cùng ổ đĩa để khôi phục an toàn.");
    const disk = await statfs(root);
    if (disk.bavail * disk.bsize < required * 1.2 + 512 * 1024 * 1024) throw new Error("Không đủ dung lượng để sao lưu dữ liệu. Hãy giải phóng dung lượng trước khi cập nhật.");
    const active = await jsonFile<ActiveVersion>(resolve(root, "active.json"), { directory: job.previous, version: process.env.appVersion || "2.0.12", bootId: "" });
    await saveJson(resolve(snapshot, "active.json"), active);
    job.switching = true;
    await change(job, "Đang khóa thao tác ghi mới và chờ tác vụ đang chạy hoàn tất", "prepareSwitch");
    await waitIdle(job);
    if (!await sourceUnchanged(job.previous, sourceSnapshot)) throw new Error("Có chỉnh sửa cục bộ mới trong lúc biên dịch. Bản đang chạy được giữ nguyên; hãy kiểm tra và cập nhật lại để sao lưu thay đổi mới nhất.");
    switching = true; job.handoff = true;
    await change(job, "Đang dừng server để sao lưu dữ liệu nhất quán");
    await saveJson(resolve(root, "hold.json"), { hold: true });
    await stopServer();
    await change(job, "Đang sao lưu dữ liệu và cấu hình", "backupData");
    await cp(job.dataDirectory, resolve(snapshot, "data"), { recursive: true, dereference: false, force: false, errorOnExist: true });
    job.snapshotComplete = true; await change(job, "Đang cài các plugin đã có", "activate");
    for (const name of ["imageStudio", "videoStudio", "huobaoDrama", "promptLibrary"]) {
      const target = resolve(job.dataDirectory, "nodes", `${name}.umd.js`);
      try { await access(target); } catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") continue; throw cause; }
      const { readFile, writeAtomic } = await import("@toonflow/file");
      await writeAtomic(target, await readFile(resolve(job.stage, "plugins/dist", `${name}.umd.js`)));
    }
    job.bootId = crypto.randomUUID();
    await saveJson(resolve(root, "records", `${job.id}.json`), { source: job.source, commit: job.candidate.commit, mergedCommit: job.mergedCommit, build: job.build, version: job.version, createdAt: Date.now() });
    await saveJson(resolve(root, "active.json"), { directory: job.stage, previous: job.previous, version: job.version, bootId: job.bootId, snapshot: job.id, build: job.build });
    await change(job, "Đang khởi động và xác nhận đúng bản build mới", "verify");
    await saveJson(resolve(root, "hold.json"), { hold: false });
    await waitHealthy(job, job.bootId, job.build);
    await change(job, "Cập nhật thành công; server đã xác nhận đúng bản build", "complete");
  } catch (cause) {
    job.error = cause instanceof Error ? cause.message : "Cập nhật thất bại.";
    if (switching) {
      try { await rollback(job); await change(job, "Cập nhật lỗi; đã khôi phục phiên bản trước"); }
      catch (failure) { job.error += ` Khôi phục chưa hoàn tất: ${failure instanceof Error ? failure.message : String(failure)}`; await change(job, "Cần khôi phục thủ công từ bản sao được giữ lại"); }
    } else { job.switching = false; await change(job, "Cập nhật chưa được áp dụng"); }
  } finally {
    job.running = false; job.finishedAt = Date.now(); await saveJson(jobPath, job);
    await rm(resolve(root, "operation.lock"), { force: true });
  }
}
async function serve() {
  const initialDirectory = resolve(process.argv[4]!);
  const dataDirectory = resolve(process.env.TOONFLOW_DATA_DIR || resolve(initialDirectory, "data"));
  await mkdir(root, { recursive: true, mode: 0o700 });
  const lockPath = resolve(root, "manager.lock");
  let managerLock;
  try { managerLock = await open(lockPath, "wx", 0o600); }
  catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== "EEXIST") throw cause;
    const previousLock = await jsonFile<{ pid?: number }>(lockPath, {});
    if (alive(previousLock.pid)) throw new Error("Trình quản lý server đã chạy.");
    await rm(lockPath);
    managerLock = await open(lockPath, "wx", 0o600);
  }
  await managerLock.writeFile(JSON.stringify({ pid: process.pid }));
  await managerLock.close();
  const manager = await jsonFile<{ pid?: number }>(resolve(root, "manager.json"), {});
  if (alive(manager.pid)) throw new Error("Trình quản lý server đã chạy. Không mở thêm server trên cùng dữ liệu.");
  await saveJson(resolve(root, "manager.json"), { pid: process.pid });
  if (!await jsonFile<ActiveVersion | null>(resolve(root, "active.json"), null)) await saveJson(resolve(root, "active.json"), { directory: initialDirectory, version: process.env.appVersion || "2.0.12", bootId: crypto.randomUUID() });
  let child: ReturnType<typeof spawn> | undefined; let stopped = false;
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => { stopped = true; child?.kill("SIGTERM"); });
  while (!stopped) {
    const job = await jsonFile<UpdateJob | null>(jobPath, null);
    const worker = await jsonFile<{ id?: string; pid?: number }>(resolve(root, "worker.json"), {});
    const workerPid = job?.workerPid || (worker.id === job?.id ? worker.pid : undefined);
    if (job?.running && workerPid && !alive(workerPid)) {
      if (job.handoff) {
        try { await rollback(job, false); job.error = "Tiến trình cập nhật bị gián đoạn; đang khởi động lại bản trước."; }
        catch (cause) { job.error = `Cập nhật gián đoạn. Giữ bản sao dữ liệu để khôi phục: ${String(cause)}`; }
      }
      job.running = false; await change(job, "Cập nhật bị gián đoạn");
      await rm(resolve(root, "operation.lock"), { force: true });
    }
    if ((await jsonFile(resolve(root, "hold.json"), { hold: false })).hold) { await delay(500); continue; }
    const active = await jsonFile<ActiveVersion>(resolve(root, "active.json"), { directory: initialDirectory, version: "2.0.12", bootId: "" });
    if (active.directory !== initialDirectory && !within(resolve(root, "versions"), active.directory)) throw new Error("Đường dẫn phiên bản đang chạy không hợp lệ.");
    const log = await open(resolve(root, "server.log"), "a", 0o600);
    child = spawn(process.execPath, [resolve(active.directory, "build/server/index.js")], { cwd: active.directory, env: { ...process.env, appVersion: active.version, TOONFLOW_DATA_DIR: dataDirectory, TOONFLOW_UPDATE_ROOT: root, TOONFLOW_UPDATE_MANAGED: "1", TOONFLOW_UPDATE_BOOT_ID: active.bootId }, stdio: ["ignore", log.fd, log.fd] });
    let terminating = false;
    const instance = child;
    const control = setInterval(() => { void (async () => {
      if (terminating) return;
      const pending = await jsonFile<UpdateJob | null>(jobPath, null);
      const owner = await jsonFile<{ id?: string; pid?: number }>(resolve(root, "worker.json"), {});
      const pid = pending?.workerPid || (owner.id === pending?.id ? owner.pid : undefined);
      if (pending?.running && pid && !alive(pid)) {
        if (pending.handoff) { terminating = true; instance.kill("SIGTERM"); return; }
        pending.running = false; pending.error = "Tiến trình tải hoặc biên dịch đã bị gián đoạn. Bản hiện tại được giữ nguyên.";
        await change(pending, "Cập nhật bị gián đoạn");
        await rm(resolve(root, "operation.lock"), { force: true });
      }
      const stop = await jsonFile<{ bootId?: string }>(resolve(root, "stop.json"), {});
      if (!stop.bootId || stop.bootId !== active.bootId) return;
      terminating = true;
      instance.kill("SIGTERM");
      const force = setTimeout(() => { if (instance.exitCode === null) instance.kill("SIGKILL"); }, 30000);
      force.unref();
    })().catch(console.error); }, 250);
    try {
      await new Promise<void>((done, reject) => { child!.once("spawn", done); child!.once("error", reject); });
      await saveJson(resolve(root, "runtime.json"), { pid: child.pid, bootId: active.bootId });
      console.log(`Toonflow server PID ${child.pid}; nhật ký ${resolve(root, "server.log")}`);
      await new Promise<void>(done => child!.once("exit", () => done()));
    } finally { clearInterval(control); await log.close(); }
    await delay(500);
  }
  await saveJson(resolve(root, "manager.json"), { pid: null });
  await rm(lockPath, { force: true });
}
if (mode === "serve") await serve();
else if (mode === "update") await install();
else throw new Error("Chế độ cập nhật không hợp lệ.");
