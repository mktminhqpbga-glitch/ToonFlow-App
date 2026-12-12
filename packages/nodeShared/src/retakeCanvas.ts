import { inject } from "vue";
import { useVueFlow } from "@vue-flow/core";
import type { NodeVideoResult } from "@toonflow/nodes-scaffold/nodeAi";
import { isNodeOutput } from "@toonflow/nodes-scaffold/values";
import type { StudioReference } from "./studioContext";

export function getCanvasImageReferences(nodes: readonly unknown[]) {
  const images = new Map<string, StudioReference>();
  for (const node of nodes) {
    if (!node || typeof node !== "object" || !("data" in node) || !node.data || typeof node.data !== "object") continue;
    const { label: nodeLabel, outputs } = node.data as { label?: unknown; outputs?: unknown };
    if (!outputs || typeof outputs !== "object") continue;
    for (const output of Object.values(outputs)) {
      if (!isNodeOutput(output) || output.dataType !== "IMAGE") continue;
      const { url: path, mimeType } = output.value;
      const label = typeof nodeLabel === "string" && nodeLabel.trim() || path.split(/[\\/]/).at(-1) || "Ảnh Canvas";
      if (!images.has(path)) images.set(path, { path, mimeType, label });
    }
  }
  return [...images.values()];
}

export function retakeVideoNode(result: NodeVideoResult, jobId: string, label: string, position = { x: 0, y: 0 }) {
  return {
    id: `retake-${jobId}`, type: "remote-videoNode", position,
    data: { label, outputs: { video: { dataType: "VIDEO" as const, value: { url: result.path, mimeType: result.mimeType } } } },
  };
}

export function useRetakeCanvas(sourceId: string) {
  const flow = useVueFlow();
  const getCanvas = inject<(() => { id: string } | undefined) | undefined>("canvas", undefined);
  const batchHistory = inject<(action: () => Promise<void>) => Promise<void>>("batchCanvasHistory", action => action());
  return () => {
    const canvasId = getCanvas?.()?.id;
    return {
      canvasId,
      async getCanvasImages() {
        if (!canvasId || canvasId !== getCanvas?.()?.id) throw new Error("Canvas đang dùng đã thay đổi.");
        return getCanvasImageReferences(flow.getNodes.value);
      },
      async addRetakeToCanvas(result: NodeVideoResult, jobId: string) {
        await batchHistory(async () => {
          if (!canvasId || canvasId !== getCanvas?.()?.id || !flow.nodeTypes?.value?.["remote-videoNode"]) {
            throw new Error("Canvas đã thay đổi hoặc node Video chưa được bật. Bạn vẫn có thể tải bản ghép xuống.");
          }
          const nodes = flow.getNodes.value;
          if (nodes.some(node => node.id === `retake-${jobId}` || node.type === "remote-videoNode" && node.data.outputs?.video?.value?.url === result.path)) return;
          const source = flow.findNode(sourceId);
          const x = source ? source.computedPosition.x + source.dimensions.width + 80 : 0;
          let y = source?.computedPosition.y ?? 0;
          for (const other of [...nodes].sort((a, b) => a.computedPosition.y - b.computedPosition.y)) {
            const position = other.computedPosition;
            if (position.x < x + 320 && position.x + other.dimensions.width > x
              && position.y < y + 320 && position.y + other.dimensions.height > y) y = position.y + other.dimensions.height + 40;
          }
          flow.addNodes(retakeVideoNode(result, jobId, `${source?.data.label || "Video"} · Bản ghép`, { x, y }));
        });
      },
    };
  };
}
