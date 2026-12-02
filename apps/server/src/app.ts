import logger from "morgan";
import express from "express";
import cors from "cors";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { lstat, readFile, readdir, unlink } from "@toonflow/file";
import type { Request, Response, NextFunction } from "express";
import buildRoute from "@/core";
import { errorFromCause } from "@/lib/responseFormat";
import desktopRequest from "@/lib/desktop";
import { getRuntimePlatform } from "@/lib/platform";
import initializePlugins from "@/utils/plugins/initialize";
import { languageRequest, setLocaleFallback, translateError, translateMessage } from "@/lib/i18n";
import { mac2ApiProviders } from "@/utils/mac2Api/contract";
import { detectLocale, normalizeLocale } from "@toonflow/i18n";

const autoInstallProviders = ["apiMart.ts", "metaso.ts", "compshare.ts", "muse2Api.ts", ...Object.keys(mac2ApiProviders).map(id => `${id}.ts`)];
const modelPickerNodes = ["audioGenerationNode", "director3dNode", "frameAnalysisNode", "imageGenerationNode", "textNode", "videoGenerationNode"]
  .map(name => `${name}.umd.js`);
const canvasPortNodes = [...modelPickerNodes, ...["audioNode", "imageNode", "videoNode"].map(name => `${name}.umd.js`)];

export async function createApp({
  webRoot,
  appVersion = "",
  dataDirectory,
  toolsRoot,
  nodesRoot,
  extRoot,
  providersRoot,
  skillsRoot,
  agentsRoot,
  pluginRevision,
}: {
  webRoot: string;
  appVersion?: string;
  dataDirectory?: string;
  toolsRoot?: string;
  nodesRoot?: string;
  extRoot?: string;
  providersRoot?: string;
  skillsRoot?: string;
  agentsRoot?: string;
  pluginRevision?: string;
}) {
  // conf 由下方的路由动态加载，必须先确定整个进程共用的数据目录。
  if (dataDirectory) process.env.TOONFLOW_DATA_DIR = resolve(dataDirectory);
  const { default: conf } = await import("@/utils/conf");
  const providerDirectory = resolve(dirname(conf.path), "providers");
  const providerDirectoryInfo = await lstat(providerDirectory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (providerDirectoryInfo) {
    if (providerDirectoryInfo.isSymbolicLink() || !providerDirectoryInfo.isDirectory()) throw new Error("供应商目录不能是符号链接或文件");
    // ACT: 仅迁移清理已移除的内置适配文件；不递归删除目录，不改其他用户供应商。
    for (const file of await readdir(providerDirectory, { withFileTypes: true })) {
      if (file.name.toLowerCase() !== "tfrouter.ts" || (!file.isFile() && !file.isSymbolicLink())) continue;
      await unlink(resolve(providerDirectory, file.name)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      });
    }
  }
  const { initializeNetwork } = await import("@/utils/network");
  await initializeNetwork();
  setLocaleFallback(() => normalizeLocale((conf.get("settings", {}).ui as { language?: unknown } | undefined)?.language)
    ?? detectLocale([Intl.DateTimeFormat().resolvedOptions().locale]));
  if (dataDirectory && toolsRoot)
    await initializePlugins(resolve(dataDirectory, "tools"), toolsRoot, /^[a-z][a-zA-Z0-9]*\.tool\.js$/, pluginRevision);
  if (dataDirectory && nodesRoot) {
    const nodeDirectory = resolve(dataDirectory, "nodes");
    await initializePlugins(nodeDirectory, nodesRoot, /^[a-z][a-zA-Z0-9]*\.umd\.js$/, pluginRevision);
    // ACT: 更新旧版安装中的内置模型选择器，保留自定义节点和节点配置。
    if (pluginRevision === undefined) {
      await initializePlugins(nodeDirectory, nodesRoot, modelPickerNodes, "1", "modelPickerRevision");
      await initializePlugins(nodeDirectory, nodesRoot, ["videoMergeNode.umd.js"], "2", "videoMergeNodeRevision");
      await initializePlugins(nodeDirectory, nodesRoot, canvasPortNodes, "1", "canvasPortNodeRevision");
      await initializePlugins(nodeDirectory, nodesRoot, ["textNode.umd.js", "imageGenerationNode.umd.js", "videoGenerationNode.umd.js"], "1", "canvasPromptDockRevision");
      await initializePlugins(nodeDirectory, nodesRoot, ["imageGenerationNode.umd.js", "videoGenerationNode.umd.js"], "2", "generationTimerRevision");
      await initializePlugins(nodeDirectory, nodesRoot, ["frameAnalysisNode.umd.js"], "1", "frameAnalysisScriptRevision");
      await initializePlugins(nodeDirectory, nodesRoot, ["textNode.umd.js", "frameAnalysisNode.umd.js", "director3dNode.umd.js"], "3", "textGenerationSafetyRevision");
    }
  }
  if (dataDirectory && extRoot) {
    const { default: initializeExt } = await import("@/utils/plugins/initializeExt");
    await initializeExt(resolve(dataDirectory, "ext"), extRoot, pluginRevision);
  }
  // ACT: 内置媒体供应商随构建同步，其他供应商文件和独立保存的配置保留。
  if (dataDirectory && providersRoot) {
    const sourceDirectory = resolve(providersRoot, "media");
    let providerRevision = pluginRevision;
    if (providerRevision === undefined) {
      const hash = createHash("sha256");
      for (const name of autoInstallProviders) {
        const source = await readFile(resolve(sourceDirectory, name)).catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return Buffer.alloc(0);
          throw error;
        });
        hash.update(name).update("\0").update(source).update("\0");
      }
      providerRevision = hash.digest("hex");
    }
    await initializePlugins(resolve(dataDirectory, "providers"), sourceDirectory, autoInstallProviders, providerRevision);
  }
  // ACT: 技能和团队只补首次安装，保留用户修改。
  if (dataDirectory && skillsRoot) await initializePlugins(resolve(dataDirectory, "skills"), skillsRoot);
  if (dataDirectory && agentsRoot) await initializePlugins(resolve(dataDirectory, "agents"), agentsRoot);
  const app = express();
  app.locals.appVersion = appVersion;
  // ACT: 内置身份取自当前发行包的目录，不依赖作者或安装记录；更新后的同名插件仍属于内置插件。
  app.locals.builtinPlugins = Object.fromEntries(await Promise.all(
    Object.entries({ tool: toolsRoot, node: nodesRoot, ext: extRoot, skill: skillsRoot, agent: agentsRoot }).map(async ([type, root]) => {
      const entries = root ? await readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      }) : [];
      const pattern = type === "tool" ? /^[a-z][a-zA-Z0-9]*\.tool\.js$/ : type === "ext" ? /^ext-[a-z][a-zA-Z0-9]*\.umd\.js$/ : /^[a-z][a-zA-Z0-9]*\.umd\.js$/;
      const names = entries.filter(entry => type === "skill" || type === "agent" ? entry.isDirectory() : entry.isFile() && pattern.test(entry.name))
        .map(entry => entry.isDirectory() ? entry.name : entry.name.replace(/\.(?:tool|umd)\.js$/, ""));
      return [type, new Set(names)];
    }),
  ));

  if (getRuntimePlatform().development) {
    await buildRoute();
    app.use(logger("dev"));
  }
  const { default: macFlowUpdate, trackUpdateWork } = await import("@/utils/macFlowUpdate");
  app.use(trackUpdateWork);
  // Proxy Huobao trước các bộ đọc JSON/body để chuyển được cả video và tệp tải lên.
  const { default: huobaoProxy } = await import("@/utils/huobao/proxy");
  app.use("/huobao", (req, res, next) => {
    if (req.originalUrl === "/huobao") return res.redirect(307, "/huobao/");
    next();
  });
  app.use(["/huobao/", "/static/", "/huobao/api/v1/"], huobaoProxy);
  app.use(cors());
  app.use(languageRequest);
  const { initializeMultiTenantRuntime, multiTenantAccess } = await import("@/utils/multiTenant/runtime");
  initializeMultiTenantRuntime(app);
  app.use(multiTenantAccess);
  // VideoAFF forwards uploads and media without buffering or rewriting their bodies.
  const [{ videoAffStudioPath }, { default: videoAffStudio }] = await Promise.all([
    import("@/utils/videoAff/config"), import("@/utils/videoAff/studio"),
  ]);
  app.use(videoAffStudioPath, videoAffStudio);
  app.use("/a2a", express.json({ limit: "2mb" }));
  app.use(["/api/workspaces/files/write", "/api/assets/save"], express.raw({ type: "application/octet-stream", limit: "100mb" }));
  app.use(express.json({ limit: "100mb" }));
  app.use(express.urlencoded({ extended: true, limit: "100mb" }));
  app.use("/api/desktop", desktopRequest);
  app.use("/api/macFlowUpdate", macFlowUpdate);

  const router = await import("@/router");
  router.default(app);
  app.use("/api/mediaStudio/render", (await import("@/utils/mediaStudio/renderRoute")).default);
  app.use("/api/mediaStudio/publishVideo", (await import("@/utils/mediaStudio/publishRoute")).default);
  app.use("/api/huobao", (await import("@/utils/huobao")).default);
  app.use("/api/videoAff", (await import("@/utils/videoAff")).default);
  const [{ createMcpRouter }, { getMcpTools, runInMcpRequest }, { authorizeMcp }, { skillResources }] = await Promise.all([
    import("@toonflow/mcp"),
    import("@/utils/mcp/tools"),
    import("@/utils/mcp/control"),
    import("@/utils/mcp/resources"),
  ]);
  app.use("/mcp", createMcpRouter({ getTools: getMcpTools, authorize: authorizeMcp, resources: skillResources,
    runInRequest: runInMcpRequest,
    translate: translateMessage,
    translateError,
  }));
  const { createA2aRouter } = await import("@/agent/a2a");
  app.use("/a2a", createA2aRouter());
  app.use(express.static(webRoot));

  // 错误处理
  app.use((err: Error & { status?: number }, request: Request, response: Response, next: NextFunction) => {
    if (response.headersSent) return next(err);
    console.error(err);
    const body = errorFromCause(err);
    response.status(body.code).json(body);
  });

  const { initializeMobileLinkRuntime } = await import("@/utils/mobileLink");
  initializeMobileLinkRuntime(app);
  return app;
}
