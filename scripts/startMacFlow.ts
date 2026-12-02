import { cp, existsSync, lstat, mkdir, readFile, readdir, writeAtomic, writeFile, unlink } from "@toonflow/file";
import { randomBytes } from "node:crypto";
import { delimiter, dirname, resolve } from "node:path";
import { setTimeout } from "node:timers/promises";
import { activeHuobaoBundle, huobaoBundleState, parseHuobaoBundleState } from "./huobaoBundle";
import { parseMacFlowRelease, isNewerMacFlowRelease } from "./macFlowRelease";
import { macFlowBranch, macFlowReleaseBranch, macFlowCustomizationBranch, macFlowRepository, isValidUpdateBranch, updateChannel, type UpdateFromLauncher, type UpdateFromServer, type UpdateSnapshot } from "./macFlowUpdateProtocol";

const root = resolve(import.meta.dirname, "..");
const sourceServer = resolve(root, "apps/server");
const data = resolve(sourceServer, process.env.TOONFLOW_DATA_DIR || resolve(root, "data"));
const storage = resolve(data, "macFlowUpdate");
const statePath = resolve(storage, "state.json");
const revisionPattern = /^[a-f0-9]{40}$/;
const updateRef = "refs/macflow/stable";
const checkInterval = 5 * 60_000;
const buildTimeout = 20 * 60_000;
const release = (revision: string) => resolve(storage, revision);
const builtServer = (path: string) => resolve(path, "build/server/index.js");
const built = (path: string) => existsSync(builtServer(path)) && existsSync(resolve(path, "build/web/index.html"));
const lifetime = new AbortController();

function localGit(...args: string[]) {
  try {
    const proc = Bun.spawnSync(["git", ...args], { cwd: root, stderr: "ignore" });
    return proc.success ? proc.stdout.toString().trim() : undefined;
  } catch {
    return undefined;
  }
}

const base = localGit("rev-parse", "HEAD") || "";
const currentBranch = localGit("branch", "--show-current") || "";
let sourceBranch = process.env.MACFLOW_UPDATE_BRANCH || (["main", macFlowBranch, macFlowReleaseBranch, macFlowCustomizationBranch].includes(currentBranch) ? currentBranch : macFlowCustomizationBranch);
if (!isValidUpdateBranch(sourceBranch)) throw new Error("Nhánh cập nhật MacFlow không hợp lệ.");
const remote = localGit("config", "--get", "remote.origin.url");
const correctOrigin = [macFlowRepository, macFlowRepository + ".git",
  "git@github.com:mktminhqpbga-glitch/ToonFlow-App.git"].includes(remote || "");
const updateUnavailable = !["darwin", "linux"].includes(process.platform) ? "chế độ cập nhật hỗ trợ macOS và Linux"
  : !correctOrigin || !revisionPattern.test(base) ? "cần mở từ thư mục cài Git của MacFlow"
  : !currentBranch ? `cần chuyển sang nhánh ${macFlowBranch}`
  : localGit("status", "--porcelain", "--untracked-files=no", "--ignore-submodules=dirty") !== "" ? "thư mục Git có thay đổi chưa lưu hoặc không đọc được trạng thái"
  : "";

let run: Bun.Subprocess | undefined;
let staging: Bun.Subprocess | undefined;
let huobao: Bun.Subprocess | undefined;
const huobaoDirectory = resolve(data, "huobaoDrama");
const huobaoStatePath = resolve(huobaoDirectory, huobaoBundleState);
const managesHuobao = !process.env.TOONFLOW_HUOBAO_ORIGIN;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    lifetime.abort();
    run?.kill(signal);
    staging?.kill(signal);
    huobao?.kill(signal);
  });
}

async function startHuobao() {
  if (!managesHuobao) return;
  const directory = huobaoDirectory;
  let { path: bundle, version } = await activeHuobaoBundle(directory);
  if (existsSync(resolve(bundle, "backend/src/index.ts")) && !existsSync(resolve(bundle, "backend/src/utils/updateLifecycle.ts"))) {
    console.log("[Huobao] Đang bổ sung hỗ trợ cập nhật bản tích hợp…");
    await stageCommand([process.execPath, "scripts/prepareHuobao.ts"], root, buildTimeout, { TOONFLOW_DATA_DIR: data, MACFLOW_HUOBAO_STAGED_STATE: "" });
    ({ path: bundle, version } = await activeHuobaoBundle(directory));
  }
  const entry = resolve(bundle, "backend/src/index.ts");
  const frontend = resolve(bundle, "frontend/.output/public/index.html");
  const executable = resolve(bundle, "backend/node_modules/.bin/tsx");
  if (![entry, frontend, executable].every(existsSync)) {
    console.log("[Huobao] Chưa cài bản chạy cục bộ; hãy chạy bun scripts/prepareHuobao.ts một lần.");
    return;
  }
  const internalPort = Number(process.env.TOONFLOW_HUOBAO_INTERNAL_PORT || 5691);
  if (!Number.isInteger(internalPort) || internalPort < 1 || internalPort > 65535) throw new Error("Cổng nội bộ Huobao không hợp lệ.");
  const publicOrigin = `http://127.0.0.1:${process.env.TOONFLOW_SERVER_PORT || 3000}`;
  const origin = `http://127.0.0.1:${internalPort}`;
  const tokenPath = resolve(directory, "bridgeToken");
  await mkdir(directory, { recursive: true, mode: 0o700 });
  let token = process.env.TOONFLOW_HUOBAO_TOKEN || await readFile(tokenPath, "utf8").catch(() => "");
  if (!token) {
    token = randomBytes(32).toString("hex");
    await writeFile(tokenPath, token, { flag: "wx", mode: 0o600 }).catch(async (cause: NodeJS.ErrnoException) => {
      if (cause.code !== "EEXIST") throw cause;
      token = await readFile(tokenPath, "utf8");
    });
  }
  const workspace = resolve(directory, "data/workspace");
  if (!existsSync(workspace)) {
    await mkdir(resolve(directory, "data"), { recursive: true, mode: 0o700 });
    await cp(resolve(bundle, "backend/workspace"), workspace, { recursive: true });
  }
  const project = process.env.TOONFLOW_HUOBAO_PROJECT || "huobaoDrama";
  if (project === "huobaoDrama") await mkdir(resolve(data, "workspaces", project), { recursive: true });
  const environment = {
    ...process.env, PORT: String(internalPort), HUOBAO_HOST: "127.0.0.1",
    ...(version ? { HUOBAO_VERSION: version } : {}),
    HUOBAO_WATCHTOWER_URL: "",
    HUOBAO_DATA_DIR: resolve(directory, "data"), SQLITE_PATH: resolve(directory, "data/huobao.sqlite3"),
    WORKSPACE_PATH: workspace, FRONTEND_DIST: resolve(bundle, "frontend/.output/public"),
    PUBLIC_BASE_URL: publicOrigin, HUOBAO_PUBLIC_ORIGIN: publicOrigin, TOONFLOW_PUBLIC_URL: publicOrigin,
    TOONFLOW_HUOBAO_ORIGIN: origin, TOONFLOW_HUOBAO_PUBLIC_URL: publicOrigin,
    TOONFLOW_HUOBAO_MACFLOW_ORIGIN: publicOrigin, TOONFLOW_HUOBAO_TOKEN: token,
    TOONFLOW_HUOBAO_PROJECT: project, MYSQL_AUTO_IMPORT: "false",
  };
  Object.assign(process.env, {
    TOONFLOW_HUOBAO_ORIGIN: origin, TOONFLOW_HUOBAO_PUBLIC_URL: publicOrigin,
    TOONFLOW_HUOBAO_MACFLOW_ORIGIN: publicOrigin, TOONFLOW_HUOBAO_TOKEN: token,
    TOONFLOW_HUOBAO_PROJECT: project,
  });
  try {
    const response = await fetch(`${origin}/api/v1/health`, { signal: AbortSignal.timeout(1000) });
    if (response.ok) throw new Error("Cổng Huobao đang được tiến trình khác sử dụng. Dừng launcher cũ trước khi mở lại.");
  } catch (cause) {
    if (cause instanceof Error && cause.message.startsWith("Cổng Huobao")) throw cause;
  }
  huobao = Bun.spawn(["node", executable, "src/index.ts"], {
    cwd: resolve(bundle, "backend"), env: environment, stdin: "ignore", stdout: "inherit", stderr: "inherit",
  });
  await waitForHuobao();
  console.log("[Huobao] Đang mở Huobao " + (version || "(bộ cài cũ, chưa xác minh phiên bản)") + " qua MacFlow tại " + publicOrigin + "/huobao/");
}

async function waitForHuobao() {
  const child = huobao;
  for (let attempt = 0; attempt < 90; attempt++) {
    lifetime.signal.throwIfAborted();
    if (!child || child.exitCode !== null) throw new Error("Huobao không khởi động được.");
    try {
      const response = await fetch(`${process.env.TOONFLOW_HUOBAO_ORIGIN}/api/v1/health`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* Wait for initialization. */ }
    await setTimeout(1000, undefined, { signal: lifetime.signal });
  }
  throw new Error("Huobao chưa sẵn sàng sau khi khởi động.");
}

async function stopHuobao() {
  const child = huobao;
  if (!child || child.exitCode !== null) return;
  child.kill();
  await Promise.race([child.exited, setTimeout(5000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
  await child.exited;
  huobao = undefined;
}

if (updateUnavailable) {
  try { await startHuobao(); } catch (cause) { await stopHuobao(); throw cause; }
  console.log(`MacFlow chạy bình thường. Chế độ tự cập nhật chưa bật vì ${updateUnavailable}.`);
  run = Bun.spawn([process.execPath, builtServer(root)], {
    cwd: sourceServer, stdin: "inherit", stdout: "inherit", stderr: "inherit",
    env: { ...process.env, TOONFLOW_DATA_DIR: data, MACFLOW_INSTALL_ROOT: root },
    ipc(message: UpdateFromServer & { channel?: string }, child) {
      if (message?.channel === updateChannel && message.type === "ready") child.send({ channel: updateChannel, type: "snapshot", snapshot: {
        current: base, automatic: false, phase: "idle", disabledReason: updateUnavailable,
        sourceRepository: macFlowRepository, sourceBranch,
      } satisfies UpdateSnapshot });
    },
  });
  const code = await run.exited;
  await stopHuobao();
  process.exit(code);
}
if (!built(root)) {
  console.error("Chưa có bản MacFlow đã dựng. Chạy bun run build:server trước.");
  process.exit(1);
}

await mkdir(storage, { recursive: true, mode: 0o700 });
if (!(await lstat(storage)).isDirectory()) throw new Error("Thư mục cập nhật MacFlow không hợp lệ.");
type Saved = { base?: string; installed?: string; automatic?: boolean; huobaoBundle?: string; baseHuobaoBundle?: string; sourceBranch?: string };
const saved: Saved = await readFile(statePath, "utf8").then(text => JSON.parse(text)).catch(() => ({})) ?? {};
if (!process.env.MACFLOW_UPDATE_BRANCH && isValidUpdateBranch(saved.sourceBranch)) sourceBranch = saved.sourceBranch;
const installed = saved.base === base && typeof saved.installed === "string" && revisionPattern.test(saved.installed)
  && built(release(saved.installed)) ? saved.installed : base;
const baseHuobaoBundle = saved.base === base && saved.baseHuobaoBundle
  ? saved.baseHuobaoBundle
  : installed === base && managesHuobao ? await readFile(huobaoStatePath, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  }) : undefined;
if (managesHuobao && installed === saved.installed && typeof saved.huobaoBundle === "string") {
  parseHuobaoBundleState(saved.huobaoBundle);
  await writeAtomic(huobaoStatePath, saved.huobaoBundle);
}
try { await startHuobao(); } catch (cause) { await stopHuobao(); throw cause; }
await persist(installed, saved.automatic === true);
function releaseInfo(revision: string) {
  const raw = localGit("show", revision + ":macFlowRelease.json");
  if (raw) return parseMacFlowRelease(raw);
  return { version: "2.0.0", notes: "" };
}
let snapshot: UpdateSnapshot = { sourceRepository: macFlowRepository, sourceBranch, sourceLocked: !!process.env.MACFLOW_UPDATE_BRANCH, current: installed, currentVersion: releaseInfo(installed).version, automatic: saved.automatic === true, phase: "idle" };
let prepared: string | undefined;
let rejected: string | undefined;
let manual = false;
let busy = false;
let handoff = false;
let nextCheck = 0;
let drain: { id: string; resolve: (ready: boolean) => void } | undefined;

function send(message: UpdateFromLauncher) {
  try { run?.send({ channel: updateChannel, ...message }); }
  catch { /* The server can exit while an update is starting. */ }
}

function publish(fields: Partial<UpdateSnapshot>) {
  snapshot = { ...snapshot, ...fields };
  send({ type: "snapshot", snapshot });
}

async function stageCommand(args: string[], cwd: string, timeout = 120_000, extraEnv: Record<string, string> = {}) {
  const argsEnv = {
    ...process.env, ...extraEnv, GIT_TERMINAL_PROMPT: "0", PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH ?? ""}`,
  };
  delete argsEnv.NODE_ENV;
  const child = Bun.spawn(args, { cwd, env: argsEnv, stdin: "ignore", stdout: "inherit", stderr: "inherit",
    signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(timeout)]) });
  staging = child;
  try {
    if (await child.exited !== 0) throw new Error("Không chạy xong lệnh cập nhật");
    lifetime.signal.throwIfAborted();
  } finally {
    staging = undefined;
  }
}

async function persist(current: string, automatic: boolean) {
  const huobaoBundle = managesHuobao ? await readFile(huobaoStatePath, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  }) : undefined;
  await writeAtomic(statePath, JSON.stringify({ base, installed: current, automatic, huobaoBundle, baseHuobaoBundle, sourceBranch }));
}

async function check() {
  nextCheck = Date.now() + checkInterval;
  publish({ phase: "checking", latest: undefined, latestVersion: undefined, releaseNotes: undefined, commitsBehind: undefined, changes: undefined, message: undefined });
  await stageCommand(["git", "fetch", "--no-tags", "--no-recurse-submodules", macFlowRepository, `+refs/heads/${sourceBranch}:${updateRef}`], root);
  const latest = localGit("rev-parse", updateRef) || "";
  if (!revisionPattern.test(latest)) throw new Error("Không đọc được phiên bản trên GitHub.");
  if (latest !== snapshot.current && localGit("merge-base", "--is-ancestor", snapshot.current, latest) === undefined) {
    if (localGit("merge-base", "--is-ancestor", latest, snapshot.current) === "") {
      publish({ phase: "idle", latest: undefined, latestVersion: undefined, releaseNotes: undefined, commitsBehind: 0, changes: [], message: "Bản đang chạy đã chứa toàn bộ thay đổi trên nhánh đã chọn." });
      return;
    }
    publish({
      phase: "idle",
      latest: undefined, latestVersion: undefined, releaseNotes: undefined, commitsBehind: undefined, changes: undefined,
      message: "Nhánh MacFlow trên máy đã có thay đổi riêng. Cần đối chiếu mã nguồn trước khi cập nhật để giữ nguyên các chức năng hiện có.",
    });
    return;
  }
  const release = parseMacFlowRelease(localGit("show", latest + ":macFlowRelease.json") || "");
  if (latest !== snapshot.current && isNewerMacFlowRelease(release.version, releaseInfo(snapshot.current).version)) {
    publish({ latest: undefined, latestVersion: undefined, releaseNotes: undefined, commitsBehind: undefined, changes: undefined, phase: "idle", message: "Nhánh đã chọn có số phiên bản thấp hơn bản đang chạy. Hãy kiểm tra nguồn cập nhật." });
    return;
  }
  if (prepared !== latest) prepared = undefined;
  const count = Number(localGit("rev-list", "--count", `${snapshot.current}..${latest}`));
  const changes = (localGit("log", "--format=%h %s", "-n", "20", `${snapshot.current}..${latest}`) || "").split("\n").filter(Boolean);
  publish({ commitsBehind: Number.isSafeInteger(count) ? count : undefined, changes, latest, latestVersion: release.version, releaseNotes: release.notes, phase: latest === snapshot.current ? "idle" : "available" });
}

async function removeRelease(revision: string) {
  const target = release(revision);
  const info = await lstat(target);
  // Only a launcher-owned checkout of this exact commit may be removed.
  if (!info.isDirectory() || localGit("-C", target, "rev-parse", "HEAD") !== revision
    || localGit("worktree", "list", "--porcelain")?.split("\n").includes(`worktree ${target}`) !== true)
    throw new Error("Thư mục chuẩn bị bản mới không hợp lệ.");
  await stageCommand(["git", "worktree", "remove", "--force", "--force", target], root);
}

async function build(revision: string) {
  publish({ phase: "building", message: undefined });
  const target = release(revision);
  if (existsSync(target)) await removeRelease(revision);
  await stageCommand(["git", "worktree", "add", "--detach", target, revision], root);
  try {
    await stageCommand([process.execPath, "install", "--frozen-lockfile"], target, buildTimeout);
    await stageCommand([process.execPath, "run", "--cwd", "apps/server", "routes"], target);
    await stageCommand([process.execPath, "run", "build:server"], target, buildTimeout);
    if (!built(target)) throw new Error("Bản mới dựng chưa đầy đủ.");
  } catch (cause) {
    if (!lifetime.signal.aborted) await removeRelease(revision).catch(console.error);
    throw cause;
  }
  if (managesHuobao) {
    publish({ message: "Đang dựng Huobao và áp dụng các bản vá tích hợp MacFlow…" });
    await stageCommand(["git", "submodule", "update", "--init", "services/huobaoDrama/upstream"], target, buildTimeout);
    await stageCommand([process.execPath, "scripts/prepareHuobao.ts"], target, buildTimeout, {
      TOONFLOW_DATA_DIR: data, MACFLOW_HUOBAO_STAGED_STATE: resolve(target, "huobaoBundle.json"),
    });
    parseHuobaoBundleState(await readFile(resolve(target, "huobaoBundle.json"), "utf8"));
  }
  prepared = revision;
  publish({ phase: "waiting", message: undefined });
}

function askToDrain() {
  const id = crypto.randomUUID();
  const answer = Promise.withResolvers<boolean>();
  drain = { id, resolve: answer.resolve };
  send({ type: "drain", id, automatic: !manual });
  return Promise.race([answer.promise, setTimeout(3000, false)]).finally(() => { drain = undefined; });
}

async function stopServer() {
  const child = run;
  if (!child || child.exitCode !== null) return;
  child.kill();
  await Promise.race([child.exited, setTimeout(5000)]);
  if (child.exitCode === null) child.kill("SIGKILL");
  await child.exited;
}

async function launch(revision: string) {
  const path = revision === base ? root : release(revision);
  const ready = Promise.withResolvers<boolean>();
  const child = Bun.spawn([process.execPath, builtServer(path)], {
    cwd: resolve(path, "apps/server"), stdin: "ignore", stdout: "inherit", stderr: "inherit",
    env: { ...process.env, TOONFLOW_DATA_DIR: data, MACFLOW_INSTALL_ROOT: root },
    ipc(message: UpdateFromServer & { channel?: string }, sender) {
      if (sender !== run || message?.channel !== updateChannel) return;
      if (message.type === "ready") ready.resolve(true);
      else if (message.type === "drain" && message.id === drain?.id) drain.resolve(message.ready);
      else if (message.type === "automatic") {
        if (busy || handoff) return;
        void persist(snapshot.current, message.enabled).then(() => publish({ automatic: message.enabled }), report);
      } else if (message.type === "branch") {
        if (busy || handoff || prepared || !isValidUpdateBranch(message.branch) || process.env.MACFLOW_UPDATE_BRANCH) return;
        busy = true;
        publish({ phase: "checking", message: "Đang lưu nhánh cập nhật…" });
        const previousBranch = sourceBranch;
        sourceBranch = message.branch;
        void persist(snapshot.current, snapshot.automatic).then(() => {
          rejected = undefined;
          nextCheck = 0;
          publish({ sourceBranch, latest: undefined, latestVersion: undefined, releaseNotes: undefined, commitsBehind: undefined, changes: undefined, phase: "idle", message: undefined });
        }, cause => { sourceBranch = previousBranch; report(cause); }).finally(() => { busy = false; });
      } else if (message.type === "check") schedule(true);
      else if (message.type === "checkInstall") {
        if (busy || handoff) return;
        manual = true;
        rejected = undefined;
        nextCheck = 0;
        schedule(true);
      }
      else if (message.type === "install") {
        if (busy || handoff) return;
        if (!snapshot.latest || snapshot.latest === snapshot.current) return;
        manual = true;
        rejected = undefined;
        schedule();
      }
    },
  });
  run = child;
  const timer = new AbortController();
  const started = await Promise.race([
    ready.promise, child.exited.then(() => false), setTimeout(60_000, false, { signal: timer.signal }).catch(() => false),
  ]);
  timer.abort();
  if (!started) {
    await stopServer();
    throw new Error("MacFlow không khởi động được.");
  }
  void child.exited.then(code => {
    if (run === child && !handoff && !lifetime.signal.aborted) void stopHuobao().finally(() => process.exit(code));
  });
}

async function activate(revision: string) {
  if (!await askToDrain()) {
    publish({ phase: "waiting" });
    return;
  }
  if (managesHuobao && huobao) {
    const response = await fetch(`${process.env.TOONFLOW_HUOBAO_ORIGIN}/api/v1/macFlowUpdateStatus`, {
      method: "POST", headers: { authorization: `Bearer ${process.env.TOONFLOW_HUOBAO_TOKEN}` },
      signal: AbortSignal.timeout(3000),
    }).catch(() => undefined);
    const status = response?.ok ? await response.json() : undefined;
    if (status?.ready !== true) {
      publish({ phase: "waiting", message: response?.ok ? "Đang chờ tác vụ Huobao hoàn tất." : "Chưa xác minh được trạng thái Huobao. Bản mới đã dựng và đang chờ kết nối lại." });
      return;
    }
  }
  const previous = snapshot.current;
  const previousBundle = managesHuobao ? await readFile(huobaoStatePath, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  }) : undefined;
  handoff = true;
  try {
    await persist(previous, snapshot.automatic);
    publish({ phase: "restarting" });
    await stopServer();
    lifetime.signal.throwIfAborted();
    try {
      if (managesHuobao) {
        const nextBundle = await readFile(resolve(release(revision), "huobaoBundle.json"), "utf8");
        parseHuobaoBundleState(nextBundle);
        await stopHuobao();
        await writeAtomic(huobaoStatePath, nextBundle);
        await startHuobao();
      }
      await launch(revision);
      await persist(revision, snapshot.automatic);
    } catch (cause) {
      await stopServer();
      lifetime.signal.throwIfAborted();
      if (managesHuobao) {
        await stopHuobao();
        if (previousBundle) await writeAtomic(huobaoStatePath, previousBundle);
        else await unlink(huobaoStatePath);
        await startHuobao();
      }
      await launch(previous);
      throw new Error("Bản mới chưa khởi động được. MacFlow đã mở lại bản trước.", { cause });
    }
  } finally {
    handoff = false;
  }
  prepared = undefined;
  manual = false;
  publish({ current: revision, currentVersion: releaseInfo(revision).version, phase: "idle", commitsBehind: 0, changes: [], message: undefined });
  try {
    for (const name of await readdir(storage)) {
      if (name !== revision && name !== previous && revisionPattern.test(name)) await removeRelease(name);
    }
  } catch (cause) {
    console.error("[MacFlow] Chưa dọn được bản dựng cũ", cause);
  }
}

function report(error: unknown) {
  if (lifetime.signal.aborted) return;
  manual = false;
  console.error("[MacFlow] Cập nhật thất bại", error);
  const fallback = snapshot.phase === "checking"
    ? "Không kiểm tra được bản mới trên GitHub. Hãy thử lại."
    : "Chưa cài được bản mới. MacFlow vẫn dùng phiên bản trước.";
  publish({ phase: "error", message: error instanceof Error && error.message !== "Không chạy xong lệnh cập nhật" ? error.message : fallback });
}

function schedule(checkNow = false) {
  if (busy || lifetime.signal.aborted) return;
  busy = true;
  void (async () => {
    if (checkNow || Date.now() >= nextCheck) await check();
    const latest = snapshot.latest;
    if (!latest || latest === snapshot.current) { manual = false; return; }
    if (latest === rejected || (!manual && !snapshot.automatic)) return;
    try {
      if (prepared !== latest) await build(latest);
      if (manual || snapshot.automatic) await activate(latest);
      else publish({ phase: "available" });
    } catch (error) {
      rejected = latest;
      prepared = undefined;
      manual = false;
      throw error;
    }
  })().catch(report).finally(() => { busy = false; });
}

try {
  await launch(installed);
} catch (cause) {
  if (installed === base || lifetime.signal.aborted) { await stopHuobao(); throw cause; }
  if (managesHuobao && baseHuobaoBundle) {
    parseHuobaoBundleState(baseHuobaoBundle);
    await stopHuobao();
    await writeAtomic(huobaoStatePath, baseHuobaoBundle);
    await startHuobao();
  }
  await launch(base);
  await persist(base, snapshot.automatic);
  publish({ current: base, currentVersion: releaseInfo(base).version, phase: "error", message: "Đã mở lại MacFlow từ bản cài ban đầu." });
}
publish({});
schedule();
const interval = setInterval(() => schedule(), 5000);
lifetime.signal.addEventListener("abort", () => clearInterval(interval), { once: true });
