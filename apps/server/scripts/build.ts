import { $ } from "bun";
import { cp, mkdir, realpath, rm, readdir, readFile, writeAtomic } from "@toonflow/file";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import config from "../../../electrobun.config";
import copyDocumentPackages from "./copyDocumentPackages";
import copySandboxPackages from "./copySandboxPackages";
import { command } from "../src/utils/appUpdates/shared";

const projectDir = resolve(import.meta.dirname, "../../..");
const outputDirectory = resolve(projectDir, "build/server");
const agentDirectory = dirname(await realpath(Bun.resolveSync("@earendil-works/pi-coding-agent", resolve(projectDir, "apps/server"))));
const photonDirectory = dirname(Bun.resolveSync("@silvia-odwyer/photon-node", agentDirectory));
// ACT: 团队暂不打包，恢复时取消注释。
// await $`${process.execPath} run build:teams`.cwd(projectDir);
await $`${process.execPath} run build`.cwd(resolve(projectDir, "packages/mcp"));
await mkdir(outputDirectory, { recursive: true });
// ACT: 移除旧版构建遗留的宿主 SDK，避免增量构建继续把它带入发布目录。
await rm(resolve(outputDirectory, "pluginSdk"), { recursive: true, force: true });
// ACT: Photon、anydoc 与沙盒依赖保留运行时目录，WASM/Worker 不依赖源码目录或启动位置。
const pluginHash = createHash("sha256");
for (const group of ["nodes", "tools", "ext"]) {
  const directory = resolve(projectDir, "build", group);
  const entries = await readdir(directory, { withFileTypes: true }).catch((cause: NodeJS.ErrnoException) => { if (cause.code === "ENOENT") return []; throw cause; });
  for (const entry of entries.filter(entry => entry.isFile() && entry.name.endsWith(".js")).sort((left, right) => left.name.localeCompare(right.name))) {
    pluginHash.update(`${group}/${entry.name}\0`);
    pluginHash.update(await readFile(resolve(directory, entry.name)));
  }
}
const pluginRevision = `${config.app.version}:${pluginHash.digest("hex")}`;
const sourceCommit = process.env.TOONFLOW_UPDATE_SOURCE_COMMIT;
const buildInfo = {
  id: crypto.randomUUID(), builtAt: Date.now(),
  commit: await command(["git", "rev-parse", "HEAD"], projectDir).catch(() => ""),
  branch: await command(["git", "branch", "--show-current"], projectDir).catch(() => ""),
  sourceCommit: sourceCommit && /^[a-f0-9]{40}$/.test(sourceCommit) ? sourceCommit : undefined,
  localChanges: !!await command(["git", "status", "--porcelain"], projectDir).catch(() => ""),
};
await $`${process.execPath} build src/index.ts --target=bun --minify --external @silvia-odwyer/photon-node --external @firecrawl/anydoc --external @firecrawl/anydoc-wasm --external just-bash --define ${`process.env.appVersion:${JSON.stringify(config.app.version)}`} --define ${`process.env.TOONFLOW_PLUGIN_REVISION:${JSON.stringify(pluginRevision)}`} --define ${`process.env.TOONFLOW_BUILD_INFO:${JSON.stringify(JSON.stringify(buildInfo))}`} --outdir ${outputDirectory}`.cwd(resolve(projectDir, "apps/server"));
await writeAtomic(resolve(outputDirectory, "buildInfo.json"), JSON.stringify(buildInfo, null, 2));
await $`${process.execPath} build src/utils/appUpdates/updateProcess.ts --target=bun --minify --outdir ${outputDirectory}`.cwd(resolve(projectDir, "apps/server"));
const bootstrap = await Bun.build({ entrypoints: [resolve(projectDir, "apps/server/scripts/updateLocal.ts")], target: "bun", minify: true, define: { "process.env.TOONFLOW_BOOTSTRAP_WORKER": JSON.stringify(await readFile(resolve(outputDirectory, "updateProcess.js"), "utf8")) } });
if (!bootstrap.success) throw new AggregateError(bootstrap.logs, "Không đóng gói được công cụ nâng cấp cục bộ.");
await mkdir(resolve(projectDir, "plugins/dist"), { recursive: true });
await writeAtomic(resolve(projectDir, "plugins/dist/updateLocal.js"), await bootstrap.outputs[0]!.text());
await $`${process.execPath} build packages/ffmpeg/src/ffmpegWorker.ts --target=bun --minify --outdir ${outputDirectory}`.cwd(projectDir);
await $`${process.execPath} build apps/server/src/utils/localModel/onnx/localModelProcess.ts --target=bun --minify --outdir ${outputDirectory}`.cwd(projectDir);
await $`${process.execPath} build packages/tools/sandbox/src/sandboxProcess.ts --target=bun --minify --external just-bash --outdir ${outputDirectory}`.cwd(projectDir);
const photonOutput = resolve(projectDir, "build/server/node_modules/@silvia-odwyer/photon-node");
await rm(photonOutput, { recursive: true, force: true });
await cp(photonDirectory, photonOutput, { recursive: true });
await copyDocumentPackages(resolve(projectDir, "build/server/node_modules"));
await copySandboxPackages(resolve(projectDir, "build/server/node_modules"));
const skillsOutput = resolve(projectDir, "build/skills");
await rm(skillsOutput, { recursive: true, force: true });
await cp(resolve(projectDir, "packages/skills"), skillsOutput, { recursive: true });
// ACT: 内置供应商改为在线获取，清除旧构建副本，避免增量发布继续携带静态源码。
await rm(resolve(projectDir, "build/providers"), { recursive: true, force: true });
