import { cp, existsSync, mkdir, mkdtemp, readFile, rm, writeAtomic } from "@toonflow/file";
import { basename, resolve } from "node:path";
import { huobaoBundleState, parseHuobaoBundleState } from "./huobaoBundle";

const root = resolve(import.meta.dirname, "..");
const source = resolve(root, "services/huobaoDrama/upstream");
const data = resolve(root, "apps/server", process.env.TOONFLOW_DATA_DIR || resolve(root, "data"));
const directory = resolve(data, "huobaoDrama");

if (!existsSync(resolve(source, "backend/package-lock.json"))) {
  throw new Error("Chưa có mã Huobao. Chạy git submodule update --init --recursive services/huobaoDrama/upstream.");
}
function git(cwd: string, ...args: string[]) {
  const result = Bun.spawnSync(["git", ...args], { cwd, stderr: "inherit" });
  if (!result.success) throw new Error("Không xác minh được mã nguồn Huobao.");
  return result.stdout.toString().trim();
}

const revision = git(source, "rev-parse", "HEAD");
const pinned = git(root, "ls-tree", "HEAD", "services/huobaoDrama/upstream").split(/\s+/);
if (pinned[0] !== "160000" || pinned[2] !== revision || git(source, "status", "--porcelain", "--untracked-files=no")) {
  throw new Error("Huobao chưa ở đúng commit đã ghim hoặc có thay đổi chưa lưu. Kiểm tra Git submodule trước khi dựng.");
}
const { version } = JSON.parse(await readFile(resolve(source, "desktop/package.json"), "utf8"));


async function command(args: string[], cwd: string) {
  const process = Bun.spawn(args, {
    cwd, stdin: "ignore", stdout: "inherit", stderr: "inherit",
    env: { ...Bun.env, npm_config_cache: resolve(directory, "npmCache"), npm_config_registry: "https://registry.npmjs.org/", npm_config_userconfig: "/dev/null" },
  });
  if (await process.exited !== 0) throw new Error(`Lệnh chuẩn bị Huobao thất bại: ${args[0]}`);
}

async function usePublicRegistry(folder: string) {
  const lockPath = resolve(folder, "package-lock.json");
  const lock = JSON.parse(await readFile(lockPath, "utf8")) as {
    packages: Record<string, { resolved?: string }>;
  };
  for (const entry of Object.values(lock.packages)) delete entry.resolved;
  await writeAtomic(lockPath, JSON.stringify(lock));
}

await mkdir(directory, { recursive: true, mode: 0o700 });
// Dựng ở thư mục riêng; bản đang chạy và dữ liệu phim không bị ghi đè.
const bundle = await mkdtemp(resolve(directory, "bundle-"));
try {
  const state = parseHuobaoBundleState(JSON.stringify({ bundle: basename(bundle), version, revision }));
  const filter = (path: string) => !["node_modules", ".output", ".nuxt", ".git"].includes(basename(path));
  await cp(resolve(source, "backend"), resolve(bundle, "backend"), { recursive: true, filter });
  await cp(resolve(source, "frontend"), resolve(bundle, "frontend"), { recursive: true, filter });
  await command(["node", resolve(root, "services/huobaoDrama/prepareLocale.cjs"), bundle], root);
  await command(["node", resolve(root, "services/huobaoDrama/prepareMacFlow.cjs"), bundle], root);
  await usePublicRegistry(resolve(bundle, "frontend"));
  await usePublicRegistry(resolve(bundle, "backend"));
  await command(["npm", "ci", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org/"], resolve(bundle, "backend"));
  await command(["npm", "ci", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org/"], resolve(bundle, "frontend"));
  await command(["npm", "run", "generate"], resolve(bundle, "frontend"));
  if (!["backend/src/index.ts", "backend/src/routes/macFlow.ts", "backend/node_modules/.bin/tsx",
    "frontend/.output/public/index.html"].every(path => existsSync(resolve(bundle, path)))) {
    throw new Error("Bộ cài Huobao chưa đầy đủ.");
  }
  // Chỉ công bố bản mới sau khi mọi bước dựng thành công.
  await writeAtomic(process.env.MACFLOW_HUOBAO_STAGED_STATE || resolve(directory, huobaoBundleState), JSON.stringify(state));
} catch (cause) {
  await rm(bundle, { recursive: true, force: true }).catch(console.error);
  throw cause;
}
console.log(`Đã dựng Huobao ${version} (${revision.slice(0, 8)}). Bộ cài đã sẵn sàng để MacFlow áp dụng.`);
