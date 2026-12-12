import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve, dirname } from "node:path";
import { createHash } from "node:crypto";
import { mkdir, symlink, realpath, readFile, writeAtomic } from "@toonflow/file";
import { createNodeConfig } from "../packages/nodeScaffold/index.ts";

const root = resolve(import.meta.dirname, "..");
const requireWeb = createRequire(resolve(root, "apps/web/package.json"));
const requireI18n = createRequire(resolve(root, "packages/i18n/package.json"));
const requireServer = createRequire(resolve(root, "apps/server/package.json"));
const { build } = await import(pathToFileURL(requireWeb.resolve("vite")).href);
const aliases = Object.fromEntries(["runtime", "nodeAi", "workspaceFiles"].map(name => [`@toonflow/nodes-scaffold/${name}`, requireWeb.resolve(`@toonflow/nodes-scaffold/${name}`)]));
for (const name of ["studioPlugin", "studioPanel", "studioPreview", "studioContext", "promptTransfer", "stylePicker"]) aliases[`@toonflow/node-shared/${name}`] = requireWeb.resolve(`@toonflow/node-shared/${name}`);
const output = resolve(root, "plugins/dist");
await mkdir(output, { recursive: true });
const plugins = [["imageStudio", "Xưởng tạo ảnh"], ["videoStudio", "Xưởng tạo video"], ["huobaoDrama", "Huobao Drama"], ["promptLibrary", "Thư viện prompt"]];
for (const [name, label] of plugins) {
  const directory = resolve(root, "plugins", name!);
  const modules = resolve(directory, "node_modules/@toonflow");
  await mkdir(modules, { recursive: true });
  const localDependencies = [["nodes-scaffold", "nodeScaffold"], ["node-shared", "nodeShared"], ["i18n", "i18n"], ["assets", "assets"], ["file", "file"]];
  if (name === "videoStudio") localDependencies.push(["node-video", "nodes/videoNode"]);
  for (const [dependency, target] of localDependencies) {
    const link = resolve(modules, dependency!);
    try { await realpath(link); } catch (cause) { if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause; await symlink(resolve(root, "packages", target!), link, "dir"); }
  }
  if (name === "promptLibrary" || name === "videoStudio") {
    const dependencies = ["zod", "vue", "element-plus", "@tabler/icons-vue"];
    if (name === "videoStudio") dependencies.push("vite");
    for (const dependency of dependencies) {
      const link = resolve(directory, "node_modules", dependency);
      await mkdir(dirname(link), { recursive: true });
      const source = dirname((dependency === "zod" ? requireServer : requireWeb).resolve(`${dependency}/package.json`));
      try { await realpath(link); } catch (cause) { if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause; await symlink(source, link, "dir"); }
    }
    const bin = resolve(directory, "node_modules/.bin/vue-tsc");
    await mkdir(dirname(bin), { recursive: true });
    try { await realpath(bin); } catch (cause) { if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause; await symlink(resolve(dirname(requireWeb.resolve("vue-tsc/package.json")), "bin/vue-tsc.js"), bin); }
  }
  const config = createNodeConfig({ name: name!, page: true, requiresWorkspace: name !== "promptLibrary", canvas: name === "imageStudio" || name === "videoStudio", displayName: label!, author: "Toonflow Addons", github: "https://github.com/mktminhqpbga-glitch/ToonFlow-App" }, pathToFileURL(resolve(directory, "build.ts")).href, { outDir: output, syncToData: false });
  config.resolve = { alias: aliases };
  if (["huobaoDrama", "promptLibrary", "videoStudio", "imageStudio"].includes(name!)) {
    const revision = createHash("sha256");
    if (name === "huobaoDrama") {
      revision.update(await readFile(resolve(root, "packages/assets/fonts/vietnameseFonts.json")));
      revision.update(await readFile(resolve(root, "packages/assets/fonts/vietnamese.css")));
      for (const file of ["src/resourcePatch.ts", "src/episodeEditing.ts", "resources/bridge.ts", "resources/vietnamese.json", "resources/vietnameseErrors.ts", "resources/agentDiagnostics.ts", "resources/useEpisodeScript.ts", "resources/useToonflowAssetPicker.ts", "resources/toonflowAssetPicker.vue", "resources/toonflowUrls.ts", "resources/inlineVietnamese.ts", "resources/inlineVietnamese.json", "../../packages/i18n/src/transform.ts"]) revision.update(await readFile(resolve(directory, file)));
    }
    const server = await Bun.build({ entrypoints: [resolve(directory, "src/service.ts")], target: "bun", minify: true, packages: "bundle", plugins: [{ name: "parserOnlySfc", setup(builder) {
      // Only parse SFC source; the browser distribution avoids optional template engines used by compileStyle/preprocessors.
      builder.onResolve({ filter: /^@vue\/compiler-sfc$/ }, () => ({ path: resolve(dirname(requireI18n.resolve("@vue/compiler-sfc/package.json")), "dist/compiler-sfc.esm-browser.js") }));
    } }], define: { "process.env.TOONFLOW_HUOBAO_RESOURCE_REVISION": JSON.stringify(revision.digest("hex")) } });
    if (!server.success) throw new AggregateError(server.logs, `Không biên dịch được dịch vụ ${label}.`);
    const metadata = { name, version: JSON.parse(await readFile(resolve(directory, "package.json"), "utf8")).version, displayName: label, description: `Dịch vụ ${label}`, author: "Toonflow Addons", github: "https://github.com/mktminhqpbga-glitch/ToonFlow-App", configRules: [], components: [] };
    const service = `/*! toonflowTool:${JSON.stringify(metadata)} */\n${await server.outputs[0]!.text()}`;
    config.plugins!.push({ name: "pluginService", enforce: "post", generateBundle(_options, bundle) {
      const chunk = bundle[`${name}.umd.js`];
      if (!chunk || chunk.type !== "chunk") throw new Error(`Thiếu tệp plugin ${label}.`);
      const header = chunk.code.match(/^\/\*! toonflowNode:([^\r\n]*) \*\//);
      if (!header) throw new Error("Thiếu siêu dữ liệu plugin.");
      chunk.code = chunk.code.replace(header[0], () => `/*! toonflowNode:${JSON.stringify({ ...JSON.parse(header[1]!), serverTool: service }).replaceAll("/", "\\u002f")} */`);
    } });
  }
  await build(config);
}
if (process.argv.includes("--install")) {
  const data = process.env.TOONFLOW_DATA_DIR;
  if (!data) throw new Error("Hãy đặt TOONFLOW_DATA_DIR để cài plugin vào đúng dữ liệu ứng dụng.");
  await mkdir(resolve(data, "nodes"), { recursive: true });
  for (const [name] of plugins) await writeAtomic(resolve(data, "nodes", `${name}.umd.js`), await readFile(resolve(output, `${name}.umd.js`)));
}
console.log(`Đã tạo ${plugins.length} plugin trong ${output}`);
