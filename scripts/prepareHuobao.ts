import { cp, existsSync, mkdir, readFile, writeAtomic } from "@toonflow/file";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = resolve(root, "services/huobaoDrama/upstream");
const data = resolve(root, process.env.TOONFLOW_DATA_DIR || "data");
const directory = resolve(data, "huobaoDrama");
const bundle = resolve(directory, "bundle");

if (!existsSync(resolve(source, "backend/package-lock.json"))) {
  throw new Error("Chưa có mã Huobao. Chạy git submodule update --init --recursive services/huobaoDrama/upstream.");
}
if (existsSync(bundle) && (existsSync(resolve(bundle, "backend")) !== existsSync(resolve(bundle, "frontend")))) {
  throw new Error("Thư mục Huobao chỉ có một phần mã nguồn, cần kiểm tra trước khi cài tiếp.");
}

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
if (!existsSync(resolve(bundle, "backend"))) {
  await cp(resolve(source, "backend"), resolve(bundle, "backend"), { recursive: true });
  await cp(resolve(source, "frontend"), resolve(bundle, "frontend"), { recursive: true });
}
if (!existsSync(resolve(bundle, "backend/src/routes/macFlow.ts"))) {
  await command(["node", resolve(root, "services/huobaoDrama/prepareLocale.cjs"), bundle], root);
  await command(["node", resolve(root, "services/huobaoDrama/prepareMacFlow.cjs"), bundle], root);
}
await usePublicRegistry(resolve(bundle, "frontend"));
await usePublicRegistry(resolve(bundle, "backend"));
if (!existsSync(resolve(bundle, "backend/node_modules/.bin/tsx"))) await command(["npm", "ci", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org/"], resolve(bundle, "backend"));
if (!existsSync(resolve(bundle, "frontend/.output/public/index.html"))) await command(["npm", "ci", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org/"], resolve(bundle, "frontend"));
await command(["npm", "run", "generate"], resolve(bundle, "frontend"));
if (!existsSync(resolve(bundle, "frontend/.output/public/index.html"))) throw new Error("Huobao chưa tạo được giao diện.");
console.log("Đã dựng Huobao. Khởi động MacFlow bằng bun run start:managed để dùng /huobao/.");
