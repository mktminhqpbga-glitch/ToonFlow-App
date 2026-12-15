import type { Plugin } from "vite";
import { transformSource } from "./transform.ts";

export function i18nPlugin(): Plugin {
  return {
    name: "toonflowI18n",
    enforce: "pre",
    transform(source, id) {
      const path = id.replaceAll("\\", "/");
      if (/\/packages\/tools\/browser\/src\/browserPanel\.vue$/.test(path)) return transformSource(source, path, { module: "@toonflow/tool-browser/i18nVue" });
      if (!/\/(?:apps\/web\/src|packages\/providerWeb|packages\/multiTenant\/(?:adminWeb|userWeb)|packages\/(?:asr|pluginServer)\/src)\//.test(path) && !/\/packages\/ffmpeg\/src\/browser\.ts$/.test(path)) return;
      return transformSource(source, path);
    },
  };
}
