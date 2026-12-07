<template>
  <el-dialog v-model="visible" class="characterCreatorDialog" title="Tạo nhân vật"
    width="min(880px, calc(100vw - 24px))" appendToBody :closeOnClickModal="false"
    :showClose="!busy" :closeOnPressEscape="!busy">
    <div class="characterComposer">
      <section class="characterFields" aria-label="Thiết lập nhân vật">
        <label>Tên nhân vật<el-input v-model="name" maxlength="120" :disabled="busy" placeholder="Tên để gọi bằng @" /></label>
        <label>Mô hình ảnh
          <div class="modelRow">
            <modelSelect v-model="modelKey" :empty="!models.length" :loading="loadingModels" :disabled="busy" filterable
              placeholder="Chọn mô hình ảnh" @change="rememberModel">
              <el-option v-for="model in models" :key="getNodeModelKey(model)" :value="getNodeModelKey(model)" :label="`${model.label} · ${model.providerLabel}`" />
            </modelSelect>
            <el-button :icon="IconRefresh" aria-label="Tải lại mô hình" :disabled="busy" @click="loadModels" />
          </div>
        </label>
        <el-button v-if="!loadingModels && !models.length && context.openSettings" size="small" @click="context.openSettings('mediaModel')">Cài đặt AI ảnh và video</el-button>
        <div class="characterPrompt">
          <span>Prompt nhân vật</span>
          <promptInput v-model="promptModel" v-model:text="prompt" :references="referenceMentions"
            :attachCharacter="attachCharacter" :disabled="busy" ariaLabel="Prompt nhân vật"
            placeholder="Mô tả ngoại hình và phong cách. Gõ @ để chèn ảnh nhân vật." />
        </div>
        <details v-if="selected?.rules?.length">
          <summary>Tùy chọn nhà cung cấp</summary>
          <modelForm v-model="providerOptions" :rules="selected.rules" :disabled="busy" />
        </details>
        <div class="characterReferences">
          <strong>Ảnh tham chiếu</strong>
          <div class="characterButtons">
            <el-button size="small" :icon="IconUpload" :disabled="busy" @click="input?.click()">Tải ảnh lên</el-button>
            <el-button size="small" :disabled="busy" @click="pickAssets">Chọn từ thư viện</el-button>
            <el-button size="small" :disabled="busy" @click="pickCharacter">Chọn nhân vật</el-button>
          </div>
          <input ref="input" type="file" accept="image/*" multiple hidden @change="uploadImages" />
          <div v-if="references.length" class="characterRefs">
            <div v-for="image in references" :key="image.path">
              <studioPreview :context="context" :media="image" :label="image.label" compact />
              <el-button circle size="small" :icon="IconX" :aria-label="`Bỏ ${image.label}`" :disabled="busy"
                @click="references = references.filter(item => item.path !== image.path)" />
            </div>
          </div>
        </div>
      </section>
      <section class="characterOutput" aria-label="Ảnh nhân vật tạo được">
        <strong>Kết quả</strong>
        <el-empty v-if="!results.length" :imageSize="112" :description="generating ? 'Đang tạo ảnh nhân vật…' : 'Ảnh nhân vật sẽ hiện ở đây.'" />
        <el-checkbox-group v-else v-model="selectedPaths" class="characterResults">
          <div v-for="(image, index) in results" :key="image.path">
            <studioPreview :context="context" :media="image" :label="`Ảnh kết quả ${index + 1}`" compact />
            <el-checkbox :value="image.path">Chọn ảnh {{ index + 1 }}</el-checkbox>
          </div>
        </el-checkbox-group>
      </section>
    </div>
    <el-alert v-if="error || compatibilityError" class="creatorError" :title="error || compatibilityError" type="error" :closable="false" showIcon />
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">Đóng</el-button>
      <el-button :loading="generating" :disabled="busy || !selected || !name.trim() || !prompt.trim() || !!compatibilityError"
        :type="results.length ? 'default' : 'primary'" @click="generate">{{ results.length ? 'Tạo lại ảnh' : 'Tạo ảnh nhân vật' }}</el-button>
      <el-button v-if="results.length" type="primary" :disabled="busy || !name.trim() || !selectedPaths.length" @click="save">Lưu vào Kho nhân vật</el-button>
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { computed, inject, onMounted, onScopeDispose, ref, shallowRef, watch } from "vue";
import { IconRefresh, IconUpload, IconX } from "@tabler/icons-vue";
import { findNodeModel, getNodeModelIdentity, getNodeModelKey, useNodeModelMemory,
  type NodeImageRequest, type NodeImageResult, type NodeMediaModel } from "@toonflow/nodes-scaffold/nodeAi";
import type { ConfirmMediaCost } from "@toonflow/node-shared/useNodeGeneration";
import type { AnyTagProps } from "x-sender";
import { promptReferencePattern } from "@toonflow/node-shared/promptText";
import type { ReferenceMention } from "@toonflow/node-shared/useNodeReferences";
import { getModelFormValues } from "@toonflow/node-shared/useModelForm";
import { useCharacterLibrary } from "@toonflow/node-shared/characterReferences";
import { getMediaMimeType } from "@toonflow/node-shared/mediaTypes";
import type { StudioContext, StudioReference } from "@toonflow/node-shared/studioContext";
import modelSelect from "@toonflow/node-shared/modelSelect";
import promptInput from "@toonflow/node-shared/promptInput";
import modelForm from "@toonflow/node-shared/modelForm";
import studioPreview from "@toonflow/node-shared/studioPreview";

const props = defineProps<{ context: StudioContext }>();
const visible = defineModel<boolean>({ required: true });
const library = useCharacterLibrary();
const confirmCost = inject<ConfirmMediaCost | undefined>("confirmMediaCost", undefined);
const memory = useNodeModelMemory("image");
const lifetime = new AbortController();
onScopeDispose(() => lifetime.abort());
const name = ref("");
const prompt = ref("");
const promptModel = ref<AnyTagProps[][]>([]);
const error = ref("");
const input = ref<HTMLInputElement>();
const reading = ref(false);
const generating = ref(false);
const loadingModels = ref(false);
const modelKey = ref("");
const models = shallowRef<NodeMediaModel[]>([]);
const selected = computed(() => findNodeModel(models.value, modelKey.value));
const providerOptions = ref<Record<string, unknown>>({});
const references = shallowRef<StudioReference[]>([]);
const referenceMentions = computed<ReferenceMention[]>(() => references.value.map((image, index) => ({
  id: image.path, name: image.label, label: image.label, value: `{{ref ${index + 1}}}`, dataType: "IMAGE",
  avatar: library?.previews.get(image.path),
})));
const results = shallowRef<NodeImageResult[]>([]);
const selectedPaths = ref<string[]>([]);
const busy = computed(() => reading.value || generating.value || loadingModels.value);
const compatibilityError = computed(() => {
  if (prompt.value.length > 8000) return "Prompt nhân vật tối đa 8.000 ký tự.";
  const modes = selected.value?.mode;
  if (!modes?.length) return "";
  const count = references.value.length;
  const valid = modes.some(mode => mode === "text" && count === 0 || mode === "singleImage" && count === 1 || mode === "multiReference" && count > 0);
  return valid ? "" : "Số ảnh tham chiếu hiện tại không phù hợp với mô hình. Hãy đổi mô hình hoặc điều chỉnh ảnh.";
});
watch(references, images => { for (const image of images) void library?.preview(image); });
watch(selected, model => { providerOptions.value = model ? getModelFormValues(model, {}) : {}; });
function rememberModel() { if (modelKey.value) memory.set(modelKey.value); }
async function loadModels() {
  if (loadingModels.value) return;
  loadingModels.value = true;
  error.value = "";
  try {
    models.value = (await props.context.ai.getMediaModels(lifetime.signal, true)).filter(model => model.type === "image");
    const model = selected.value ?? findNodeModel(models.value, memory.get()) ?? models.value[0];
    modelKey.value = model ? getNodeModelKey(model) : "";
  } catch (cause) { showError(cause); }
  finally { loadingModels.value = false; }
}
onMounted(loadModels);
function showError(cause: unknown) {
  if (!lifetime.signal.aborted) error.value = cause instanceof Error ? cause.message : "Không thực hiện được thao tác.";
}
async function addReferences(action: () => Promise<StudioReference[]>) {
  if (busy.value) return;
  reading.value = true;
  error.value = "";
  try {
    const images = (await action()).filter(item => item.mimeType.startsWith("image/"));
    const merged = [...new Map([...references.value, ...images].map(image => [image.path, image])).values()];
    if (merged.length > 64) throw new Error("Mỗi yêu cầu nhận tối đa 64 ảnh tham chiếu.");
    references.value = merged;
  } catch (cause) { showError(cause); }
  finally { reading.value = false; }
}
function uploadImages(event: Event) {
  const element = event.target as HTMLInputElement;
  const files = [...element.files ?? []].filter(file => getMediaMimeType(file).startsWith("image/"));
  element.value = "";
  return addReferences(() => Promise.all(files.map(file => props.context.upload(file))));
}
function pickAssets() { return addReferences(() => props.context.pickAssets("image/*", true)); }
function pickCharacter() {
  return addReferences(async () => {
    const image = await library?.pick();
    return image ? [image] : [];
  });
}
async function attachCharacter(image: StudioReference) {
  if (!library || library.directory.value !== props.context.directory) return;
  await addReferences(async () => [image]);
  return referenceMentions.value.find(item => item.id === image.path);
}
async function generate() {
  const model = selected.value;
  if (!model || busy.value || !name.value.trim() || !prompt.value.trim() || compatibilityError.value) return;
  generating.value = true;
  error.value = "";
  const signal = lifetime.signal;
  try {
    const markers = new Set(referenceMentions.value.map(reference => reference.value));
    const text = prompt.value.trim();
    for (const [marker] of text.matchAll(promptReferencePattern)) {
      if (!markers.has(marker)) throw new Error(`Không tìm thấy ảnh cho ${marker}. Hãy gõ @ để chọn lại.`);
    }
    const mapping = referenceMentions.value.map(reference => `${reference.value}: ${reference.name}`).join("\n");
    const request: NodeImageRequest = {
      ...getNodeModelIdentity(model), directory: props.context.directory, outputDirectory: "assets/characterDrafts",
      prompt: mapping ? `Ảnh tham chiếu theo thứ tự đính kèm\n${mapping}\n\n${text}` : text,
      images: references.value.map(({ path, mimeType }) => ({ path, mimeType })),
      other: getModelFormValues(model, providerOptions.value),
    };
    if (confirmCost && !await confirmCost({ providerId: model.providerId, providerLabel: model.providerLabel, mediaType: "image" },
      quoteSignal => props.context.ai.getMediaPrice({ ...request, mediaType: "image" }, quoteSignal), signal)) return;
    const images = await props.context.ai.generateImage(request, signal);
    if (!images.length) throw new Error("Mô hình không trả về ảnh nhân vật.");
    results.value = images;
    selectedPaths.value = [images[0]!.path];
  } catch (cause) { showError(cause); }
  finally { generating.value = false; }
}
function save() {
  library?.save(results.value.filter(item => selectedPaths.value.includes(item.path)).map(image => ({ ...image, label: name.value.trim() })), name.value);
}
</script>
<style scoped lang="scss">
.characterComposer { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, .85fr); gap: 18px; }
.characterFields, .characterFields label, .characterReferences, .characterOutput { display: grid; min-width: 0; align-content: start; gap: 8px; }
.characterFields { gap: 14px; }
.characterOutput { padding: 14px; border: 1px solid var(--el-border-color-light); border-radius: var(--el-border-radius-base); }
.characterButtons, .modelRow { display: flex; flex-wrap: wrap; gap: 6px; }
.modelRow { flex-wrap: nowrap; }
.modelRow > :first-child { min-width: 0; flex: 1; }
.characterButtons .el-button, .modelRow .el-button { margin: 0; }
.characterRefs, .characterResults { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 78px), 1fr)); gap: 8px; }
.characterRefs > div { position: relative; width: 76px; }
.characterRefs { grid-template-columns: repeat(auto-fill, 76px); }
.characterRefs .el-button { position: absolute; right: 2px; top: 2px; }
.characterPrompt { display: grid; gap: 8px; min-width: 0; }
.characterPrompt :deep(.promptInputWrap) { margin: 0; }
.characterPrompt :deep(.promptInput) { min-height: 112px; padding: 9px; border: 1px solid var(--el-border-color-light); border-radius: var(--el-border-radius-base); }
.characterPrompt :deep(.chat-rich-text) { min-height: 92px; }
.characterPrompt :deep(.chat-placeholder-wrap) { padding: 9px; }
.characterPrompt :deep(.promptInput:focus-within) { border-color: var(--el-color-primary); }
.creatorError { margin-top: 12px; }
:global(.characterCreatorDialog.el-dialog) { max-height: 94dvh; display: flex; flex-direction: column; margin-top: 3vh; }
:global(.characterCreatorDialog .el-dialog__body) { min-height: 0; overflow: auto; }
@media (max-width: 660px) { .characterComposer { grid-template-columns: minmax(0, 1fr); } }
</style>
