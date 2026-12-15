<template>
  <studioPanel v-if="pageContext" :kind="kind" :context="pageContext">
    <template #videoTools="tools"><slot name="videoTools" v-bind="tools" /></template>
  </studioPanel>
  <nodeSkeleton v-else-if="canvasContext" v-bind="node!.nodeProps.value" :width="760">
    <studioPanel :kind="kind" :context="canvasContext!" embedded>
      <template #videoTools="tools"><slot name="videoTools" v-bind="tools" /></template>
    </studioPanel>
  </nodeSkeleton>
</template>
<script setup lang="ts">
import { nodeSkeleton, useNode, useNodeInputs } from "@toonflow/nodes-scaffold/runtime";
import { onMounted, shallowRef } from "vue";
import type { StudioContext } from "../studioContext";
import studioPanel from "./studioPanel.vue";
import { getMediaMimeType } from "../mediaTypes";
import { useRetakeCanvas } from "../retakeCanvas";
const props = defineProps<{ kind: "image" | "video"; pageContext?: StudioContext }>();
const node = props.pageContext ? undefined : useNode({ label: props.kind === "image" ? "Xưởng tạo ảnh" : "Xưởng tạo video", handles: [{ id: "references", type: "target", dataType: ["IMAGE", "VIDEO", "FILE"], label: "Tài nguyên tham chiếu" }, { id: "context", type: "target", dataType: "STRING", label: "Phong cách và ngữ cảnh" }, { id: "media", type: "source", dataType: props.kind === "image" ? "IMAGE" : "VIDEO", label: "Kết quả tạo" }] });
const inputs = node ? useNodeInputs() : undefined;
const files = node?.files.getWorkspaceFiles();
const captureRetakeCanvas = node && props.kind === "video" ? useRetakeCanvas(node.id) : undefined;
const canvasContext = shallowRef<StudioContext>();
onMounted(async () => {
  if (!node || !files) return;
  const directory = (await files.list()).directory;
  canvasContext.value = {
  directory, files, ai: node.ai, ...captureRetakeCanvas?.(),
  references: () => (inputs?.getTargetValues(node.id, "references") ?? []).flatMap(item => item.value && (item.dataType === "IMAGE" || item.dataType === "VIDEO" || item.dataType === "FILE") ? [{ path: item.value.url, mimeType: item.value.mimeType, label: `Tài nguyên từ nút ${item.source}` }] : []),
  referenceText: () => (inputs?.getTargetValues(node.id, "context") ?? []).flatMap(item => item.dataType === "STRING" && typeof item.value === "string" ? [item.value] : []).join("\n\n"),
  async upload(file) { if (file.size > 100 * 1024 * 1024) throw new Error("Tệp tham chiếu tối đa 100 MB."); return { path: await node.files.uploadFile(file), mimeType: getMediaMimeType(file) || (/\.txt$/i.test(file.name) ? "text/plain" : "application/octet-stream"), label: file.name }; },
  async pickAssets(accept, multiple = true) { return Promise.all((await node.files.pickAssets?.(accept, multiple) ?? []).map(file => this.upload(file))); },
  saveAsset() { node.nodeEvent.emit("save"); },
  async sendCanvas(results) {
    const result = results[0];
    if (result) node.outputs.value.media = { dataType: props.kind === "image" ? "IMAGE" : "VIDEO", value: { url: result.path, mimeType: result.mimeType } };
    await node.nodeEvent.emit("save");
  },
  async onResult(results) { await this.sendCanvas(results); },
  async action(name, action, args = {}) {
    const response = await fetch("/api/pluginPages/action", { method: "POST", headers: { "Content-Type": "application/json", "X-Toonflow-Workspace": "1" }, body: JSON.stringify({ name, action, args, directory }) });
    const result = await response.json() as { code: number; message?: string; data: unknown };
    if (!response.ok || result.code !== 200) throw new Error(result.message || "Chưa thực hiện được thao tác của xưởng.");
    return result.data;
  },
  };
});
</script>
