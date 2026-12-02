import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve, dirname } from "node:path";
import { createHash } from "node:crypto";
import { mkdir, symlink, realpath, readFile, writeAtomic } from "@toonflow/file";
import { createNodeConfig } from "../packages/nodeScaffold/index.ts";

const root = resolve(import.meta.dirname, "..");
const requireWeb = createRequire(resolve(root, "apps/web/package.json"));
const requireI18n = createRequire(resolve(root, "packages/i18n/package.json"));
const { build } = await import(pathToFileURL(requireWeb.resolve("vite")).href);
const aliases = Object.fromEntries(["runtime", "nodeAi", "workspaceFiles"].map(name => [`@toonflow/nodes-scaffold/${name}`, requireWeb.resolve(`@toonflow/nodes-scaffold/${name}`)]));
for (const name of ["studioPlugin", "studioPanel", "studioPreview", "studioContext"]) aliases[`@toonflow/node-shared/${name}`] = requireWeb.resolve(`@toonflow/node-shared/${name}`);
const output = resolve(root, "plugins/dist");
await mkdir(output, { recursive: true });
for (const [name, label] of [["imageStudio", "Xưởng tạo ảnh"], ["videoStudio", "Xưởng tạo video"], ["huobaoDrama", "Huobao Drama"]]) {
  const directory = resolve(root, "plugins", name!);
  const modules = resolve(directory, "node_modules/@toonflow");
  await mkdir(modules, { recursive: true });
  for (const [dependency, target] of [["nodes-scaffold", "nodeScaffold"], ["node-shared", "nodeShared"], ["i18n", "i18n"], ["assets", "assets"]]) {
    const link = resolve(modules, dependency!);
    try { await realpath(link); } catch (cause) { if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause; await symlink(resolve(root, "packages", target!), link, "dir"); }
  }
  const config = createNodeConfig({ name: name!, page: true, displayName: label!, author: "Toonflow Addons", github: "https://github.com/mktminhqpbga-glitch/ToonFlow-App" }, pathToFileURL(resolve(directory, "build.ts")).href, { outDir: output, syncToData: false });
  config.resolve = { alias: aliases };
  if (name === "huobaoDrama") {
    const revision = createHash("sha256");
    revision.update(await readFile(resolve(root, "packages/assets/fonts/vietnameseFonts.json")));
    revision.update(await readFile(resolve(root, "packages/assets/fonts/vietnamese.css")));
    for (const file of ["src/resourcePatch.ts", "resources/bridge.ts", "resources/vietnamese.json", "resources/vietnameseErrors.ts", "resources/useToonflowAssetPicker.ts", "resources/toonflowAssetPicker.vue", "resources/inlineVietnamese.ts", "resources/inlineVietnamese.json", "../../packages/i18n/src/transform.ts"]) revision.update(await readFile(resolve(directory, file)));
    const server = await Bun.build({ entrypoints: [resolve(directory, "src/service.ts")], target: "bun", minify: true, packages: "bundle", plugins: [{ name: "parserOnlySfc", setup(builder) {
      // Only parse SFC source; the browser distribution avoids optional template engines used by compileStyle/preprocessors.
      builder.onResolve({ filter: /^@vue\/compiler-sfc$/ }, () => ({ path: resolve(dirname(requireI18n.resolve("@vue/compiler-sfc/package.json")), "dist/compiler-sfc.esm-browser.js") }));
    } }], define: { "process.env.TOONFLOW_HUOBAO_RESOURCE_REVISION": JSON.stringify(revision.digest("hex")) } });
    if (!server.success) throw new AggregateError(server.logs, "Không biên dịch được dịch vụ Huobao.");
    const metadata = { name, version: "5.0.4", displayName: label, description: "Dịch vụ Huobao nội bộ", author: "Toonflow Addons", github: "https://github.com/chatfire-AI/huobao-drama", configRules: [], components: [] };
    const service = `/*! toonflowTool:${JSON.stringify(metadata)} */\n${await server.outputs[0]!.text()}`;
    config.plugins!.push({ name: "huobaoService", enforce: "post", generateBundle(_options, bundle) {
      const chunk = bundle[`${name}.umd.js`];
      if (!chunk || chunk.type !== "chunk") throw new Error("Thiếu tệp plugin Huobao.");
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
  for (const name of ["imageStudio", "videoStudio", "huobaoDrama"]) await writeAtomic(resolve(data, "nodes", `${name}.umd.js`), await readFile(resolve(output, `${name}.umd.js`)));
}
console.log(`Đã tạo ba plugin trong ${output}`);
