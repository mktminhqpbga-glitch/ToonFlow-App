import { createApp, watch, type App } from "vue";
import { createPinia } from "pinia";
import { createPersistedState } from "pinia-plugin-persistedstate";
import type { UserSession } from "@toonflow/multi-tenant-user-web/types";
import type { NodeModelMemory } from "@toonflow/nodes-scaffold/nodeAi";
import { actualPlatform } from "@/lib/platform";
import { pluginServerKey } from "@toonflow/plugin-server/vue";
import { createPluginServerHost } from "@/lib/pluginServer";

export async function createCreationApp(session: UserSession): Promise<App<Element>> {
  // ACT: 创作端的模块会注册设备轮询和 MCP 等能力；确认身份后才加载，登录页不接触全局设置。
  const [
    { default: appRoot }, { default: router }, { loadSettings, settingsStorage, multiTenantEnabled }, { registerLanguage },
    { registerAnonymousData }, { registerDownloads }, { registerDesktopProtocol }, { registerDesktopAutoUpdate },
  ] = await Promise.all([
    import("@/App.vue"), import("@/router"), import("@/stores/settings"), import("@/lib/i18n"),
    import("@/lib/anonymousData"), import("@/lib/saveFile"), import("@/lib/desktopProtocol"), import("@/stores/desktopUpdate"),
  ]);
  await loadSettings();
  const app = createApp(appRoot);
  // Keep the same saved choice when opening a plugin from Home or a node from Canvas.
  function readModelMemory(): Record<string, unknown> {
    try {
      const value = JSON.parse(settingsStorage.getItem("toonflow.nodeModels") ?? "{}");
      return value && typeof value === "object" && !Array.isArray(value) ? value : {};
    } catch { return {}; }
  }
  app.provide<NodeModelMemory>("nodeModelMemory", {
    get: type => {
      const value = readModelMemory()[type];
      return typeof value === "string" ? value : "";
    },
    set: (type, key) => {
      const memory = readModelMemory();
      if (memory[type] !== key) settingsStorage.setItem("toonflow.nodeModels", JSON.stringify({ ...memory, [type]: key }));
    },
  });
  const pluginServer = createPluginServerHost();
  app.provide(pluginServerKey, pluginServer.createServer);
  app.onUnmount(pluginServer.dispose);
  app.onUnmount(registerLanguage());
  app.use(createPinia().use(createPersistedState({ storage: settingsStorage })));
  app.use(router);
  await router.isReady();
  if (session.user?.role !== "user") app.onUnmount(registerAnonymousData());
  app.onUnmount(registerDownloads());
  if (!session.publicWeb) app.onUnmount(watch(multiTenantEnabled, enabled => { if (enabled) window.location.reload(); }));
  if (actualPlatform.isLocalDesktop && !session.publicWeb) {
    app.onUnmount(registerDesktopProtocol());
    app.onUnmount(registerDesktopAutoUpdate());
  }
  return app;
}
