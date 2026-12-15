<template>
  <footer class="variationFooter">
    <modelSelect :modelValue="selectedModel ? settings.model : ''" :empty="!models.length" class="modelSelect" filterable :loading="modelsLoading" :disabled="busy" placeholder="选择图片模型" :aria-label="`${label}模型`" noDataText="请先在设置中添加图片模型" placement="top-start" @update:modelValue="settings.model = $event" @visibleChange="(visible: boolean) => visible && refreshModels()">
      <template #label="{ label }"><modelLabel :label="label" :providerId="selectedModel?.providerId" :modelId="selectedModel?.modelId" /></template>
      <el-option-group v-for="provider in modelGroups" :key="provider.id" :label="provider.label">
        <el-option v-for="model in provider.models" :key="model.modelId" :label="model.label" :value="getNodeModelKey(model)">
          <modelLabel :label="model.label" :providerId="model.providerId" :modelId="model.modelId" />
        </el-option>
      </el-option-group>
    </modelSelect>
    <el-popover trigger="click" placement="top" :width="360" :disabled="busy || !selectedModel" :showArrow="false">
      <template #reference><el-button class="sizeButton" text :disabled="busy || !selectedModel" :aria-label="`${label}输出设置`">{{ settings.ratio || '比例' }} · {{ selectedSize || '分辨率' }}</el-button></template>
      <div class="variationSettings nodrag nopan nowheel" @pointerdown.stop @mousedown.stop @wheel.stop @keydown.stop>
        <imageOutputOptions v-model:size="settings.size" v-model:ratio="settings.ratio" v-model:other="settings.other" :model="selectedModel" :sizes="sizeOptions" :ratios="ratioOptions" :disabled="busy" @update:ratio="ratioFromSource = false" />
      </div>
    </el-popover>
    <el-button type="primary" :icon="IconSparkles" :loading="generating" :disabled="busy || modelsLoading || !source || !selectedModel || !prompt.trim()" @click="generate">{{ buttonLabel ?? '生成图片' }}</el-button>
  </footer>
</template>

<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from "vue";
import { useNode, useVueFlow } from "@vue-flow/core";
import { ElButton, ElOption, ElOptionGroup, ElPopover } from "element-plus";
import { IconSparkles } from "@tabler/icons-vue";
import { getNodeModelKey, useNodeAi, useNodeModelSelection, useNodeToolsContext, type NodeMediaModel, type NodeMediaValue } from "@toonflow/nodes-scaffold/runtime";
import { groupNodeModels } from "@toonflow/node-shared/groupNodeModels";
import modelLabel from "@toonflow/node-shared/modelLabel";
import modelSelect from "@toonflow/node-shared/modelSelect";
import imageOutputOptions from "@toonflow/node-shared/imageOutputOptions";
import { useImageModelForm } from "@toonflow/node-shared/useModelForm";
import { showNodeError } from "@toonflow/node-shared/showNodeError";
import { useImageVariationNode } from "../useImageVariationNode";

const props = defineProps<{
  settings: { model: string; size: string; ratio: string; other: Record<string, unknown> };
  source?: NodeMediaValue;
  aspectRatio: number;
  prompt: string;
  label: string;
  buttonLabel?: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{ generated: [] }>();
const generating = defineModel<boolean>("generating", { default: false });
const { id, node } = useNode();
const { findNode, getEdges } = useVueFlow();
const ai = useNodeAi({ onModelsChanged: () => void refreshModels() });
const getNodeTools = useNodeToolsContext();
const createVariation = useImageVariationNode();
const models = shallowRef<NodeMediaModel[]>([]);
const modelsLoading = ref(false);
const busy = computed(() => props.disabled || generating.value);
const modelGroups = computed(() => groupNodeModels(models.value));
const selectedModel = useNodeModelSelection(models, computed({ get: () => props.settings.model, set: value => { props.settings.model = value; } }));
const { sizeOptions, ratioOptions, selectedSize } = useImageModelForm(computed(() => props.settings), selectedModel);
let generationController: AbortController | undefined;
let disposed = false;
let inheritModelConfig = true;
let ratioFromSource = !props.settings.ratio;

function nearestRatio() {
  const numeric = ratioOptions.value.map(value => ({ value, number: value.split(":").map(Number).reduce((width, height) => width / height) })).filter(item => Number.isFinite(item.number) && item.number > 0);
  return props.aspectRatio && numeric.length ? numeric.sort((left, right) => Math.abs(Math.log(left.number / props.aspectRatio)) - Math.abs(Math.log(right.number / props.aspectRatio)))[0]!.value : ratioOptions.value[0]!;
}

watch(selectedModel, choice => {
  if (!choice) return;
  if (ratioFromSource && props.aspectRatio) { props.settings.ratio = nearestRatio(); ratioFromSource = false; }
}, { flush: "sync" });
watch(() => props.aspectRatio, value => {
  if (value && ratioFromSource && selectedModel.value) { props.settings.ratio = nearestRatio(); ratioFromSource = false; }
});
watch(() => [props.source?.url, props.source?.mimeType], () => generationController?.abort(), { flush: "sync" });
onMounted(refreshModels);
onScopeDispose(() => { disposed = true; generationController?.abort(); });

async function refreshModels() {
  if (modelsLoading.value || busy.value) return;
  modelsLoading.value = true;
  try {
    const result = await ai.getMediaModels();
    if (disposed) return;
    if (inheritModelConfig) {
      const inheritOther = !props.settings.model;
      for (const key of ["model", "size", "ratio"] as const) {
        const value = node.data[key];
        if (!props.settings[key] && typeof value === "string" && value.trim()) props.settings[key] = value;
      }
      if (inheritOther && node.data.other && typeof node.data.other === "object" && !Array.isArray(node.data.other)) props.settings.other = { ...node.data.other, ...props.settings.other };
      ratioFromSource = !props.settings.ratio;
      inheritModelConfig = false;
    }
    models.value = result.filter(item => item.type === "image");
    if (!props.settings.model) {
      const choice = modelGroups.value[0]?.models[0];
      props.settings.model = choice ? getNodeModelKey(choice) : "";
    }
  } catch (error) { if (!disposed) showNodeError(error, "模型读取失败"); }
  finally { modelsLoading.value = false; }
}

async function generate() {
  if (disposed || busy.value || modelsLoading.value || !selectedModel.value || !props.source || !props.prompt.trim()) return;
  const controller = generationController = new AbortController();
  generating.value = true;
  try {
    const { nodeId, edgeId } = await createVariation({ ...props.settings, label: props.label, prompt: props.prompt }, controller.signal);
    const createdNode = findNode(nodeId);
    await getNodeTools().call({ nodeId, name: "node:getConfig", args: {} }, controller.signal);
    if (!createdNode || findNode(nodeId) !== createdNode || !getEdges.value.some(edge => edge.id === edgeId && edge.source === id && edge.sourceHandle === "image" && edge.target === nodeId && edge.targetHandle === "in")) {
      throw new Error("新节点或原图连接已变化，请在新节点中检查后生成");
    }
    await getNodeTools().call({ nodeId, name: "node:generateImage", args: {} }, controller.signal);
    emit("generated");
  } catch (error) { if (!controller.signal.aborted && !disposed) showNodeError(error, `${props.label}失败`); }
  finally { generating.value = false; generationController = undefined; }
}
</script>

<style scoped lang="scss">
.variationFooter {
  display: flex; align-items: center; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--el-border-color-lighter);
  .modelSelect { flex: 1; min-width: 0; }
  .sizeButton { max-width: 180px; overflow: hidden; }
  > .el-button { margin-left: 0; flex-shrink: 0; }
}
.variationSettings {
  display: grid; gap: 12px;
  label { display: grid; gap: 6px; font-size: 12px; }
}
</style>
