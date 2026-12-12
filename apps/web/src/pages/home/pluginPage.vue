<template>
  <section class="pluginPage">
    <header class="pluginToolbar">
      <label>Dự án đang dùng<select :value="workspace.project?.directory || ''" @change="openProject(($event.target as HTMLSelectElement).value)"><option value="">Chọn dự án</option><option v-for="item in workspace.projectList" :key="item.directory" :value="item.directory">{{ item.name }}</option></select></label>
      <button :disabled="busy" @click="chooseDirectory">Mở thư mục dự án</button>
      <button @click="openSettings?.('languageModel')">AI văn bản</button>
      <button @click="openSettings?.('mediaModel')">AI ảnh và video</button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="!workspace.project && requiresWorkspace">Hãy chọn hoặc mở một dự án để dùng chung kho tài nguyên và lịch sử tác vụ.</p>
    <p v-else-if="loading" role="status">{{ builtIn ? "Đang tải kho nhân vật…" : "Đang tải plugin…" }}</p>
    <component :is="component" v-else-if="component && context" :key="JSON.stringify([name, context.directory])" :pageContext="context" />
    <workspacePicker ref="picker" hideTrigger />
    <el-dialog v-model="selecting" title="Chọn tài nguyên từ thư viện chung" width="min(900px, 95vw)" appendToBody @closed="finishPick([])">
      <assetLibrary v-model="selecting" expanded :directory="workspace.project?.directory" :accept="accept" :canSelect="entry => entry.type === 'file'" @select="selectAsset" />
    </el-dialog>
    <assetLibrary ref="library" :directory="workspace.project?.directory" />
  </section>
</template>
<script setup lang="ts">
import axios from "axios";
import { computed, inject, markRaw, onScopeDispose, ref, shallowRef, watch, type Component } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { useNodeAi, type NodeMediaResult } from "@toonflow/nodes-scaffold/nodeAi";
import { uploadNodeFile } from "@toonflow/nodes-scaffold/workspaceFiles";
import type { StudioContext, StudioReference } from "@toonflow/node-shared/studioContext";
import { getCanvasImageReferences, retakeVideoNode } from "@toonflow/node-shared/retakeCanvas";
import { getMediaMimeType } from "@toonflow/node-shared/mediaTypes";
import { queuePrompt } from "@toonflow/node-shared/promptTransfer";
import useWorkspaceFiles from "@/lib/workspaceFiles";
import { useWorkspaceStore } from "@/stores/workspace";
import { loadNodeComponent } from "@/pages/workspace/panels/canvas/loadNodeComponent";
import { isCanvasFile } from "@/pages/workspace/canvasFile";
import assetLibrary from "@/pages/workspace/panels/canvas/components/assetLibrary.vue";
import workspacePicker from "./workspacePicker.vue";
const props = defineProps<{ name: string; builtIn?: "characterLibrary" }>();
const workspace = useWorkspaceStore();
const router = useRouter();
const ai = useNodeAi();
const component = shallowRef<Component>();
const error = ref("");
const loading = ref(false);
const requiresWorkspace = ref(true);
const busy = ref(false);
const picker = ref<InstanceType<typeof workspacePicker>>();
const library = ref<InstanceType<typeof assetLibrary>>();
const selecting = ref(false);
const accept = ref("");
const openSettings = inject<(id: string) => void>("openSettingsPanel");
let finishPick: (results: StudioReference[]) => void = () => {};
onScopeDispose(() => finishPick([]));
const context = computed<StudioContext | undefined>(() => {
  const directory = workspace.project?.directory || "";
  if (!directory && requiresWorkspace.value) return;
  const files = useWorkspaceFiles(() => directory);
  return {
    directory, files, ai,
    openSettings(panel) { openSettings?.(panel); },
    async openPromptLibrary() {
      const { data } = await axios.get("/api/nodes/get", { headers: { "x-toonflow-workspace": "1" } });
      if (!data.data?.some((item: { name: string; enabled: boolean }) => item.name === "promptLibrary" && item.enabled)) throw new Error("Hãy cài và bật plugin Thư viện prompt trong Chợ plugin.");
      await router.push({ path: "/home", query: { section: "plugin:promptLibrary" } });
    },
    async openStudio(kind, draft) {
      if (!directory) throw new Error("Hãy chọn dự án trước khi dùng prompt trong xưởng.");
      const { data } = await axios.get("/api/nodes/get", { headers: { "x-toonflow-workspace": "1" } });
      if (!data.data?.some((item: { name: string; enabled: boolean; page?: boolean }) => item.name === `${kind}Studio` && item.enabled && item.page)) throw new Error("Hãy cài và bật plugin xưởng tương ứng trong Chợ plugin.");
      queuePrompt(directory, kind, draft);
      await router.push({ path: "/home", query: { section: `plugin:${kind}Studio` } });
    },
    async createPromptCanvas(draft) {
      if (!directory) throw new Error("Hãy chọn dự án trước khi đưa prompt lên Canvas.");
      const { data } = await axios.get("/api/nodes/get", { headers: { "x-toonflow-workspace": "1" } });
      const needed = draft.references.length ? ["imageNode", "imageGenerationNode"] : ["imageGenerationNode"];
      if (needed.some(name => !data.data?.some((item: { name: string; enabled: boolean }) => item.name === name && item.enabled))) throw new Error("Hãy cài và bật node ảnh/tạo ảnh trước khi đưa prompt lên Canvas.");
      const targetId = crypto.randomUUID();
      const references = draft.references.map((item, index) => ({ id: crypto.randomUUID(), type: "remote-imageNode", position: { x: 0, y: index * 280 }, data: { label: item.label, outputs: { image: { dataType: "IMAGE", value: { url: item.path, mimeType: item.mimeType } } } } }));
      const target = { id: targetId, type: "remote-imageGenerationNode", position: { x: 430, y: 0 }, data: { label: draft.title || "Prompt từ thư viện", prompt: draft.prompt } };
      const edges = references.map(item => ({ id: crypto.randomUUID(), source: item.id, sourceHandle: "image", target: targetId, targetHandle: "in" }));
      const path = `canvasPrompt${Date.now()}.json`;
      await files.writeJson(path, { toonflowCanvas: true, nodes: [...references, target], edges, viewport: { x: 80, y: 80, zoom: 1 } }, true);
      await router.push({ path: "/workspace", query: { canvas: path } });
    },
    async upload(file) { if (file.size > 100 * 1024 * 1024) throw new Error("Tệp tham chiếu tối đa 100 MB."); return { path: await uploadNodeFile(files, "studioReferences", file), mimeType: getMediaMimeType(file) || (/\.txt$/i.test(file.name) ? "text/plain" : "application/octet-stream"), label: file.name }; },
    pickAssets(accepted) { accept.value = accepted; selecting.value = true; return new Promise(resolve => { finishPick = resolve; }); },
    saveAsset(result) { library.value?.openSave([{ label: result.path.split("/").at(-1) ?? "Kết quả tạo", outputs: [{ label: "Sản phẩm", output: { dataType: result.mediaType === "image" ? "IMAGE" : "VIDEO", value: { url: result.path, mimeType: result.mimeType } } }] }]); },
    async sendCanvas(results) {
      const file = `canvasStudio${Date.now()}.json`;
      const nodes = results.map((result, index) => ({ id: crypto.randomUUID(), type: `remote-${result.mediaType}Node`, position: { x: index * 420, y: 0 }, data: { label: "Kết quả từ xưởng", outputs: { [result.mediaType]: { dataType: result.mediaType === "image" ? "IMAGE" : "VIDEO", value: { url: result.path, mimeType: result.mimeType } } } } }));
      await files.writeJson(file, { toonflowCanvas: true, nodes, edges: [], viewport: { x: 80, y: 80, zoom: 1 } }, true);
      await router.push({ path: "/workspace", query: { canvas: file } });
    },
    async getCanvasImages() {
      const { entries } = await files.list();
      const images = new Map<string, StudioReference>();
      for (const entry of entries) {
        if (entry.type === "directory" && !["assets", ".agent"].includes(entry.name.toLowerCase())) {
          entries.push(...(await files.list(entry.path)).entries);
        }
        if (entry.type !== "file" || !/\.json$/i.test(entry.name) || !(await isCanvasFile(files, entry.path))) continue;
        const canvas = await files.readJson<{ toonflowCanvas?: boolean; nodes?: unknown }>(entry.path);
        if (canvas?.toonflowCanvas !== true || !Array.isArray(canvas.nodes)) continue;
        for (const image of getCanvasImageReferences(canvas.nodes)) {
          if (!images.has(image.path)) images.set(image.path, { ...image, label: `${image.label} · ${entry.path.slice(0, -5)}` });
        }
      }
      return [...images.values()];
    },
    async addRetakeToCanvas(result, jobId) {
      const file = retakeCanvasPath(jobId);
      const node = retakeVideoNode(result, jobId, "Video · Bản ghép");
      try {
        await files.writeJson(file, { toonflowCanvas: true, nodes: [node], edges: [], viewport: { x: 80, y: 80, zoom: 1 } }, true);
      } catch (cause) {
        if (!axios.isAxiosError<{ data?: { code?: string } }>(cause) || cause.response?.data?.data?.code !== "EEXIST") throw cause;
        const existing = await files.readJson<{ toonflowCanvas?: boolean }>(file);
        if (!existing?.toonflowCanvas) throw cause;
      }
    },
    async openRetakeCanvas(jobId) {
      if (workspace.project?.directory !== directory) throw new Error("Hãy mở lại dự án của bản ghép trước khi mở Canvas.");
      await router.push({ path: "/workspace", query: { canvas: retakeCanvasPath(jobId) } });
    },
    async action(name, action, args = {}) {
      const { data } = await axios.post("/api/pluginPages/action", { name, action, args, directory }, { headers: { "x-toonflow-workspace": "1" }, timeout: action === "install" ? 1800000 : 120000 });
      if (data.code !== 200) throw new Error(data.message || "Không thực hiện được thao tác plugin.");
      return data.data;
    },
  };
});
function retakeCanvasPath(jobId: string) {
  return `canvasRetake${jobId}.json`;
}
watch(() => [props.name, props.builtIn] as const, async ([name, builtIn], _old, cleanup) => {
  let stale = false; cleanup(() => { stale = true; });
  component.value = undefined; loading.value = true; error.value = "";
  try {
    if (builtIn === "characterLibrary") {
      const page = await import("@/components/characters/characterPage.vue");
      if (!stale) { requiresWorkspace.value = true; component.value = markRaw(page.default); }
      return;
    }
    const { data } = await axios.get("/api/nodes/get", { headers: { "x-toonflow-workspace": "1" } });
    const plugin = data.data?.find((item: { name: string; page?: boolean; enabled: boolean }) => item.name === name && item.page && item.enabled);
    if (!plugin || plugin.loadError) throw new Error(plugin?.loadError || "Plugin chưa được cài hoặc đã tắt. Hãy cài tệp plugin trong Chợ plugin.");
    requiresWorkspace.value = plugin.requiresWorkspace !== false;
    const loaded = await loadNodeComponent(name, plugin.url, true);
    if (!stale) component.value = markRaw(loaded as Component);
  } catch (cause) { if (!stale) error.value = cause instanceof Error ? cause.message : "Không tải được plugin."; }
  finally { if (!stale) loading.value = false; }
}, { immediate: true });
async function openProject(directory: string) { if (!directory) return; busy.value = true; try { await workspace.openProject(directory); } catch (cause) { error.value = cause instanceof Error ? cause.message : "Không mở được dự án."; } finally { busy.value = false; } }
async function chooseDirectory() { const directory = await picker.value?.chooseDirectory(); if (directory) await openProject(directory); }
async function selectAsset(entry: { name: string; path: string; type: string }) {
  if (entry.type !== "file" || !context.value) return;
  const target = context.value;
  try {
    const { data, headers } = await axios.get<ArrayBuffer>("/api/assets/read", { params: { path: entry.path }, responseType: "arraybuffer" });
    const result = await target.upload(new File([data], entry.name, { type: String(headers["content-type"] || "application/octet-stream") }));
    finishPick([result]); selecting.value = false;
  } catch (cause) { ElMessage.error(cause instanceof Error ? cause.message : "Không đọc được tài nguyên."); }
}
</script>
<style scoped lang="scss">
.pluginPage { display: flex; flex-direction: column; height: 100%; min-height: 0; gap: 16px; overflow: auto; .pluginToolbar { display: flex; flex-shrink: 0; gap: 12px; align-items: end; flex-wrap: wrap; label { display: grid; gap: 5px; } button, select { font: inherit; padding: 9px 12px; border: 1px solid var(--el-border-color); border-radius: 9px; color: var(--el-text-color-primary); background: var(--el-bg-color-overlay); } } }
</style>
