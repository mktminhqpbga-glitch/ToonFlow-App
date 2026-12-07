<template>
  <el-button v-if="trigger" @click="open()">{{ busy && pending ? 'Xem tác vụ tạo lại đoạn' : 'Tạo lại đoạn' }}</el-button>
  <el-dialog v-model="visible" class="videoRetakeDialog" title="Tạo lại đoạn video" width="min(1120px, calc(100vw - 24px))" top="4vh" appendToBody destroyOnClose
    :closeOnClickModal="false" :closeOnPressEscape="!busy && !zoomVisible" :showClose="!busy">
    <div class="retakePanel">
      <header class="retakeHeader">
        <div class="sourceActions">
          <strong v-if="sourceName" :title="sourceName">{{ sourceName }}</strong>
          <slot v-if="!busy && !pending && !result" name="alternate" />
          <el-button v-if="allowUpload" :disabled="busy || !!pending" @click="fileInput?.click()">{{ source ? 'Đổi video' : 'Tải video lên' }}</el-button>
          <input ref="fileInput" type="file" accept="video/*" hidden @change="upload" />
        </div>
        <label v-if="jobs.length" class="projectJobs">Tác vụ trong dự án
          <select :disabled="busy" :value="pending?.id ?? ''" @change="selectJob(($event.target as HTMLSelectElement).value)">
            <option value="" :disabled="!!pending">Chọn tác vụ đang chờ hoặc bản ghép</option>
            <option v-for="job in jobs" :key="job.id" :value="job.id">{{ completedJobs.includes(job.id) ? 'Đã ghép' : 'Đang xử lý' }} · {{ job.source.name || job.source.url.split('/').at(-1) }} · {{ job.start.toFixed(2) }}–{{ job.end.toFixed(2) }} giây</option>
          </select>
        </label>
      </header>
      <div v-if="error || preview.error.value" class="retakeError" role="alert">{{ error || preview.error.value }}</div>
      <p v-if="stage || preview.preparing.value" role="status" class="retakeStatus">{{ stage || 'Đang chuẩn bị bản xem trước…' }}</p>

      <section v-if="result" class="retakeResult" aria-label="Bản ghép">
        <p class="retakeStatus">Bản ghép hoàn chỉnh<span v-if="replacementDuration"> · Clip AI {{ replacementDuration.toFixed(2) }} giây, đã khớp vùng chọn {{ length.toFixed(2) }} giây</span></p>
        <video ref="mergedPlayer" :src="mediaUrls.result" controls playsinline />
        <p v-if="published" class="retakeStatus" role="status">Đã thêm bản ghép vào Canvas.</p>
        <div class="retakeButtons">
          <el-button @click="previewJoin(start)">Xem điểm nối đầu</el-button>
          <el-button @click="previewJoin(end)">Xem điểm nối cuối</el-button>
          <a v-if="mediaUrls.result" :href="mediaUrls.result" download="videoDaGhep.mp4">Tải video hoàn chỉnh</a>
          <el-button v-if="canSave" type="primary" :loading="busy" @click="saveResult">{{ saveLabel }}</el-button>
          <el-button v-if="canPublish && !published" :disabled="busy" @click="retryPublish">Thêm bản ghép vào Canvas</el-button>
          <el-button v-if="published && context?.openRetakeCanvas" :disabled="busy" @click="openResultCanvas">Mở Canvas bản ghép</el-button>
          <el-button :disabled="busy" @click="newEdit">Chỉnh đoạn khác</el-button>
        </div>
      </section>

      <div v-else-if="source" class="retakeLayout" :class="{ retakeWaiting: !!pending }">
        <section v-if="!pending" class="retakeCard retakeComposer" aria-label="Prompt và tham chiếu">
          <div class="retakePrompt"><strong>Bạn muốn sửa gì trong cảnh này?</strong>
            <promptInput v-model="promptModel" v-model:text="prompt" :references="referenceMentions" :materials="[]" :selectAsset="context?.pickAssets ? selectPromptAsset : undefined" :attachCharacter="hasCharacterLibrary ? attachCharacter : undefined" :disabled="busy"
              ariaLabel="Bạn muốn sửa gì trong cảnh này?" placeholder="Mô tả phần cần sửa. Gõ @ để chèn tham chiếu." />
          </div>
          <section class="retakeReferences" aria-label="Ảnh tham chiếu bổ sung">
            <div class="retakeSectionHeading">
              <strong>Ảnh tham chiếu</strong>
              <span v-if="extraReferences.length" class="retakeMeta">{{ extraReferences.length }} ảnh</span>
            </div>
            <div class="retakeButtons">
              <el-button v-if="context?.pickAssets" :icon="IconFolder" size="small" :disabled="busy || referencesLoading" @click="pickReference(true)">Chọn từ kho</el-button>
              <el-button v-if="hasCharacterLibrary" :icon="IconUsersGroup" size="small" :disabled="busy || referencesLoading" @click="pickCharacter">Kho nhân vật</el-button>
              <el-button :icon="IconUpload" size="small" :disabled="busy || referencesLoading" @click="referenceFileInput?.click()">Tải ảnh lên</el-button>
              <el-button v-if="context?.getCanvasImages" :icon="IconPhoto" size="small" :disabled="busy || referencesLoading" @click="loadCanvasImages">Chọn ảnh Canvas</el-button>
              <input ref="referenceFileInput" type="file" accept="image/*" multiple hidden @change="uploadReferences" />
            </div>
            <label v-if="canvasImages.length" class="canvasImages">Ảnh từ Canvas
              <el-select :modelValue="''" filterable :disabled="busy" placeholder="Chọn ảnh để đính kèm" @change="addCanvasReference">
                <el-option v-for="image in canvasImages" :key="image.path" :label="image.label" :value="image.path" :disabled="extraReferences.some(item => item.path === image.path)" />
              </el-select>
            </label>
            <ul v-if="extraReferences.length" class="referenceList">
              <li v-for="(image, index) in extraReferences" :key="image.path">
                <button type="button" class="referencePreview" :title="image.label" :aria-label="`Xem ảnh ${image.label}`"
                  :disabled="!referenceUrls.get(image.path)" @click="inspectedReference = image.path">
                  <img v-if="referenceUrls.get(image.path)" :src="referenceUrls.get(image.path)" alt="" />
                  <component v-else :is="IconPhoto" :size="24" aria-hidden="true" />
                </button>
                <span :title="image.label">{{ isCharacterImage(image.path) ? image.label : `Ảnh ${index + 1}` }}</span>
                <el-button class="removeReference" circle size="small" :icon="IconX" :aria-label="`Bỏ ảnh ${image.label}`"
                  :disabled="busy" @click="removeReference(image.path)" />
              </li>
            </ul>
            <p v-if="referenceLimitError" class="retakeError" role="alert">{{ referenceLimitError }}</p>
          </section>
        </section>
        <div class="retakeTools">
          <section class="retakeCard retakeMedia" aria-label="Xem và cắt video">
            <section v-if="preview.src.value" class="sourcePreview" aria-label="Video nguồn">
              <header class="retakeSectionHeading">
                <div><strong>Video nguồn</strong><span v-if="duration" class="retakeMeta">{{ duration.toFixed(2) }} giây</span></div>
                <el-button size="small" :icon="IconMaximize" @click="zoomVisible = true">Phóng to</el-button>
              </header>
              <div v-if="zoomVisible" class="zoomPlaceholder">Đang xem video phóng to</div>
              <teleport :to="zoomTarget ?? 'body'" :disabled="!zoomVisible || !zoomTarget">
                <video ref="player" class="sourceVideo" :src="preview.src.value" controls playsinline preload="metadata"
                  @loadedmetadata="readVideo" @timeupdate="stopAtBoundary" @seeking="syncPlayhead" @error="preview.handleError" />
              </teleport>
            </section>
            <section v-if="duration" class="timelineSection" aria-label="Chọn đoạn cần tạo lại">
              <div class="timeline">
                <videoFilmstrip :src="preview.src.value" :duration="duration" />
                <div class="timelineOutside" :style="{ width: start / duration * 100 + '%' }" />
                <div class="timelineOutside after" :style="{ width: (1 - end / duration) * 100 + '%' }" />
                <div class="timelineSelection" :style="{ left: start / duration * 100 + '%', right: (1 - end / duration) * 100 + '%' }" />
                <div class="playhead" :style="{ left: playhead / duration * 100 + '%' }" />
                <input type="range" min="0" :max="duration" step="0.01" :value="start" aria-label="Mốc đầu"
                  :disabled="busy || !!pending" @input="updateBoundary('start', $event)" />
                <input type="range" min="0" :max="duration" step="0.01" :value="end" aria-label="Mốc cuối"
                  :disabled="busy || !!pending" @input="updateBoundary('end', $event)" />
              </div>
              <div class="rangeControls">
                <label>Bắt đầu (giây)<input type="number" min="0" :max="duration" step="0.01" :value="start.toFixed(2)"
                  :disabled="busy || !!pending" @change="updateBoundary('start', $event)" /></label>
                <label>Kết thúc (giây)<input type="number" min="0" :max="duration" step="0.01" :value="end.toFixed(2)"
                  :disabled="busy || !!pending" @change="updateBoundary('end', $event)" /></label>
              </div>
              <div class="retakeSectionHeading">
                <span class="retakeMeta">{{ length.toFixed(2) }} giây được chọn</span>
                <div class="retakeButtons">
                  <el-button size="small" :icon="IconPlayerPlay" :disabled="!validRange || busy" @click="playRange">Xem đoạn chọn</el-button>
                  <el-button v-if="!pending && !prepared" size="small" :disabled="busy || !validRange" @click="preparePreview">Xem khung đầu/cuối</el-button>
                </div>
              </div>
            </section>

            <section v-if="prepared" class="boundaryFrames" aria-label="Ảnh đầu và ảnh cuối">
              <figure><img v-if="mediaUrls.first" :src="mediaUrls.first" alt="Khung hình đầu của đoạn đã cắt" /><figcaption><a v-if="mediaUrls.first" :href="mediaUrls.first" download="khungDau.jpg">Tải khung đầu</a></figcaption></figure>
              <figure><img v-if="mediaUrls.last" :src="mediaUrls.last" alt="Khung hình cuối của đoạn đã cắt" /><figcaption><a v-if="mediaUrls.last" :href="mediaUrls.last" download="khungCuoi.jpg">Tải khung cuối</a></figcaption></figure>
              <a v-if="mediaUrls.clip" :href="mediaUrls.clip" download="doanGoc.mp4">Tải đoạn gốc đã cắt</a>
            </section>

            <p v-if="pending && replacementDuration" class="retakeMeta">Clip AI {{ replacementDuration.toFixed(2) }} giây · Thời lượng ghép {{ length.toFixed(2) }} giây</p>
          </section>
          <section v-if="!pending" class="retakeCard retakeGeneration" aria-label="Thiết lập tạo lại đoạn">
            <strong>Thiết lập AI</strong>
            <section class="generationFields">
              <label>Mô hình
                <modelSelect v-model="modelKey" :empty="!models.length" :loading="modelsLoading" filterable :disabled="busy"
                  placeholder="Chọn mô hình video của ToonFlow" @change="rememberModel">
                  <el-option v-for="model in models" :key="getNodeModelKey(model)" :label="`${model.label} · ${model.providerLabel}`" :value="getNodeModelKey(model)">
                    <span>{{ model.label }} · {{ model.providerLabel }}</span>
                    <small v-if="!supportsRetake(model)" class="modelNote"> · Chưa hỗ trợ tham chiếu</small>
                  </el-option>
                </modelSelect>
              </label>
              <label>Cách gửi tham chiếu
                <el-select v-model="referenceInput" :disabled="busy || !availableInputs.length" placeholder="Theo khả năng mô hình">
                  <el-option v-for="input in availableInputs" :key="input" :label="inputLabels[input]" :value="input" />
                </el-select>
              </label>
            </section>
            <details v-if="selectedModel?.rules?.length">
              <summary>Tùy chọn nhà cung cấp</summary>
              <modelForm v-model="providerOptions" :rules="selectedModel.rules" :disabled="busy" />
            </details>
            <p v-if="modelsError" class="retakeStatus" role="alert">{{ modelsError }}</p>
            <p v-else-if="!modelsLoading && !models.length" class="retakeStatus">Chưa có mô hình video trong cài đặt ToonFlow.</p>
            <p v-else-if="selectedModel && !availableInputs.length" class="retakeStatus">Mô hình này chưa khai báo cách nhận ảnh hoặc video tham chiếu. Hãy chọn mô hình khác để tạo lại đoạn.</p>
            <div v-if="modelsError || !selectedModel || !availableInputs.length" class="retakeButtons">
              <el-button v-if="openModelSettings" size="small" :disabled="busy" @click="openModelSettings('mediaModel')">Cài đặt AI ảnh và video</el-button>
              <el-button size="small" :loading="modelsLoading" :disabled="busy" @click="loadModels(true)">Tải lại mô hình</el-button>
            </div>
            <p v-if="referenceInput === 'clip'" class="retakeStatus">Mô hình nhận đoạn video đã cắt. Hai ảnh chỉ dùng để xem trước.</p>
            <p v-if="referenceInput === 'firstImage'" class="retakeStatus">Mô hình nhận một ảnh tham chiếu. Khung hình cuối chỉ dùng để xem trước.</p>
            <p v-if="plan" class="retakeMeta">Đoạn yêu cầu {{ length.toFixed(2) }} giây<span v-if="plan.duration && Math.abs(plan.duration - length) > 0.01"> · Mô hình nhận {{ plan.duration }} giây</span></p>
            <el-checkbox v-model="keepAudio" :disabled="busy">Giữ âm thanh gốc</el-checkbox>
          </section>
        </div>
      </div>
    </div>
    <template #footer>
      <el-button v-if="busy" @click="stopWaiting">Dừng chờ</el-button>
      <el-button v-if="busy && pending" type="primary" @click="closeInBackground">Đóng và chạy ngầm</el-button>
      <el-button v-else-if="!busy" @click="visible = false">Đóng</el-button>
      <template v-if="!result && !pending">
        <el-button type="primary" :disabled="busy || referencesLoading || modelsLoading || !!modelsError || !validRange || !plan || !prompt.trim()" @click="submit">Tạo lại và ghép</el-button>
      </template>
      <template v-else-if="pending && !result && !busy">
        <el-button @click="newEdit">Chọn đoạn khác</el-button>
        <el-button v-if="receiptMissing" type="primary" @click="resume(true)">Gửi lại cùng mã</el-button>
        <el-button v-else type="primary" @click="resume()">Kiểm tra và tiếp tục</el-button>
      </template>
    </template>
  </el-dialog>
  <el-dialog v-if="visible" v-model="zoomVisible" class="retakeZoomDialog" title="Xem video nguồn" width="min(920px, calc(100vw - 24px))" alignCenter appendToBody>
    <div ref="zoomTarget" class="zoomTarget" />
  </el-dialog>
  <el-image-viewer v-if="visible && inspectedReference && referenceUrls.get(inspectedReference)"
    :urlList="[referenceUrls.get(inspectedReference)!]" teleported @close="inspectedReference = undefined" />
</template>

<script setup lang="ts">
import { computed, inject, onScopeDispose, ref, shallowReactive, shallowRef, watch } from "vue";
import { ElButton, ElCheckbox, ElDialog, ElImageViewer, ElMessage, ElOption, ElSelect } from "element-plus";
import { IconFolder, IconMaximize, IconPhoto, IconPlayerPlay, IconUpload, IconUsersGroup, IconX } from "@tabler/icons-vue";
import { createBrowserFfmpeg } from "@toonflow/ffmpeg/browser";
import { findNodeModel, getNodeModelIdentity, getNodeModelKey, useNodeAi, useNodeModelMemory, type NodeMediaModel, type NodeVideoResult } from "@toonflow/nodes-scaffold/nodeAi";
import { uploadNodeFile, type WorkspaceFiles } from "@toonflow/nodes-scaffold/workspaceFiles";
import { useMediaPreview } from "@toonflow/node-shared/mediaPreview";
import { probeMedia } from "@toonflow/node-shared/mediaCommands";
import { getMediaMimeType } from "@toonflow/node-shared/mediaTypes";
import { isCharacterImage, useCharacterLibrary } from "@toonflow/node-shared/characterReferences";
import type { StudioContext, StudioReference } from "@toonflow/node-shared/studioContext";
import modelForm from "@toonflow/node-shared/modelForm";
import modelSelect from "@toonflow/node-shared/modelSelect";
import promptInput from "@toonflow/node-shared/promptInput";
import { getPromptText, promptReferencePattern } from "@toonflow/node-shared/promptText";
import type { ReferenceMention } from "@toonflow/node-shared/useNodeReferences";
import { getModelFormValues } from "@toonflow/node-shared/useModelForm";
import type { ConfirmMediaCost } from "@toonflow/node-shared/useNodeGeneration";
import { extractVideoBoundaries, processVideo, spliceVideo } from "../videoProcessing";
import { maximumRetakeLength, minimumRetakeLength, retakeDirectory, retakeFileError, retakeOutputInstructions,
  videoRetakeModes, videoRetakePlan, videoRetakeReferenceOrder, videoRetakeReferences, type VideoRetakeInput, type VideoRetakeJob } from "../videoRetake";
import videoFilmstrip from "./videoFilmstrip.vue";

type Source = VideoRetakeJob["source"];
type Context = Pick<StudioContext, "directory" | "files"> & Partial<Pick<StudioContext, "pickAssets" | "getCanvasImages" | "addRetakeToCanvas" | "openRetakeCanvas">> & { canvasId?: string };
type Prepared = { directory: string; clip: string; first: string; last: string };
type PromptModel = NonNullable<InstanceType<typeof promptInput>["$props"]["modelValue"]>;
const props = defineProps<{ context?: Context; initialSource?: Source; preferredModel?: string; trigger?: boolean; allowUpload?: boolean; canSave?: boolean; saveLabel?: string; save?: (result: NodeVideoResult) => void | Promise<void> }>();
const ai = useNodeAi({ onModelsChanged: () => { if (visible.value && !busy.value) return loadModels(); } });
const modelMemory = useNodeModelMemory("video");
const openModelSettings = inject<((panel: string) => void) | undefined>("openSettingsPanel", undefined);
const confirmMediaCost = inject<ConfirmMediaCost | undefined>("confirmMediaCost", undefined);
const visible = ref(false);
const context = shallowRef<Context>();
const characterLibrary = useCharacterLibrary();
const hasCharacterLibrary = computed(() => !!context.value && characterLibrary?.directory.value === context.value.directory);
const source = shallowRef<Source>();
const sourceName = computed(() => source.value?.name || source.value?.url.split(/[\\/]/).at(-1));
const fileInput = ref<HTMLInputElement>();
const referenceFileInput = ref<HTMLInputElement>();
const extraReferences = shallowRef<StudioReference[]>([]);
const referenceUrls = shallowReactive(new Map<string, string>());
const inspectedReference = ref<string>();
const canvasImages = shallowRef<StudioReference[]>([]);
const referencesLoading = ref(false);
const player = ref<HTMLVideoElement>();
const zoomVisible = ref(false);
const zoomTarget = ref<HTMLElement>();
const mergedPlayer = ref<HTMLVideoElement>();
const duration = ref(0);
const start = ref(0);
const end = ref(0);
const playhead = ref(0);
const sourceSize = shallowRef({ width: 0, height: 0 });
const prompt = ref("");
const promptModel = ref<PromptModel>([]);
const keepAudio = ref(true);
const busy = ref(false);
const stage = ref("");
const error = ref("");
const models = shallowRef<NodeMediaModel[]>([]);
const modelsLoading = ref(false);
const modelsError = ref("");
const modelKey = ref("");
const providerOptions = ref<Record<string, unknown>>({});
const referenceInput = ref<VideoRetakeInput | "">("");
const prepared = shallowRef<Prepared>();
const pending = shallowRef<VideoRetakeJob>();
const jobs = shallowRef<VideoRetakeJob[]>([]);
const completedJobs = ref<string[]>([]);
const replacement = shallowRef<NodeVideoResult>();
const replacementDuration = ref(0);
const receiptMissing = ref(false);
const result = shallowRef<NodeVideoResult>();
const published = ref(false);
const mediaUrls = ref<Record<string, string>>({});
let backgrounded = false;
let controller: AbortController | undefined;
let stopAt: number | undefined;

const inputLabels = { frames: "Hai khung hình đầu/cuối", framesAndClip: "Hai khung hình và đoạn gốc", clip: "Đoạn video gốc", firstImage: "Ảnh khung hình đầu" };
const inputOrder = ["framesAndClip", "frames", "clip", "firstImage"] as const;
const length = computed(() => end.value - start.value);
const validRange = computed(() => duration.value > 0 && start.value >= 0 && end.value <= duration.value
  && length.value >= minimumRetakeLength - 0.000001 && length.value <= maximumRetakeLength + 0.000001);
const selectedModel = computed(() => findNodeModel(models.value, modelKey.value));
const referenceModes = computed(() => selectedModel.value && videoRetakeModes(selectedModel.value));
const compatibleModes = computed(() => selectedModel.value && videoRetakeModes(selectedModel.value, extraReferences.value.length));
const availableInputs = computed(() => inputOrder.filter(input => referenceModes.value?.[input]));
const referenceLimitError = computed(() => extraReferences.value.length && referenceInput.value && selectedModel.value && !compatibleModes.value?.[referenceInput.value]
  ? "Chế độ này không nhận đủ ảnh bổ sung. Hãy chọn chế độ hoặc mô hình hỗ trợ nhiều ảnh, hoặc bớt ảnh tham chiếu." : "");
const referenceMentions = computed<ReferenceMention[]>(() => {
  const input = referenceInput.value;
  const mode = input && referenceModes.value?.[input];
  const boundaries = (input && mode ? videoRetakeReferenceOrder(input, mode) : []).map((reference, index) => {
    const video = reference.type === "video";
    const first = reference.type === "firstFrame" || (reference.type === "image" && reference.index === 0);
    const id = video ? "clip" : first ? "first" : "last";
    const name = video ? "Đoạn video gốc" : first ? "Khung hình đầu" : "Khung hình cuối";
    return { id, name, value: `{{ref ${index + 1}}}`, dataType: video ? "VIDEO" : "IMAGE", avatar: video ? undefined : mediaUrls.value[id] };
  });
  return [...boundaries, ...extraReferences.value.map((image, index) => ({
    id: `extra:${image.path}`, name: image.label, value: `{{ref ${boundaries.length + index + 1}}}`, dataType: "IMAGE",
    label: isCharacterImage(image.path) ? image.label : `Ảnh ${index + 1}`, avatar: referenceUrls.get(image.path),
  }))];
});
const plan = computed(() => selectedModel.value && validRange.value && referenceInput.value
  ? videoRetakePlan(selectedModel.value, length.value, sourceSize.value.width / sourceSize.value.height, referenceInput.value, extraReferences.value.length) : undefined);
const preview = useMediaPreview(() => mediaUrls.value.source, "video");

watch(availableInputs, options => {
  if (!referenceInput.value || !options.includes(referenceInput.value)) referenceInput.value = options[0] ?? "";
});
watch(selectedModel, model => { providerOptions.value = model ? getModelFormValues(model, {}) : {}; });
watch([start, end, source], () => { prepared.value = undefined; stopAt = undefined; });
watch(visible, open => {
  if (open) return;
  zoomVisible.value = false;
  inspectedReference.value = undefined;
});
const referencePreviews = new Map<string, () => void>();
watch([visible, context, extraReferences], ([open, ctx, images], [, previousContext]) => {
  const displayed = open && ctx ? images : [];
  const paths = new Set(displayed.map(image => image.path));
  for (const [path, dispose] of referencePreviews) {
    if (ctx === previousContext && paths.has(path)) continue;
    dispose();
    referencePreviews.delete(path);
    referenceUrls.delete(path);
  }
  if (!ctx) return;
  for (const { path, mimeType } of displayed) {
    if (referencePreviews.has(path)) continue;
    const handle = ctx.files.acquireUrl?.(path, mimeType);
    let active = true;
    let objectUrl = "";
    referencePreviews.set(path, () => {
      active = false;
      handle?.release();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    });
    const url = handle?.url ?? ctx.files.read(path).then(bytes => {
      if (!active) return "";
      return objectUrl = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
    });
    void url.then(value => { if (active) referenceUrls.set(path, value); }).catch(() => {
      // ACT: ảnh xem trước lỗi không làm mất tham chiếu đã đính kèm.
    });
  }
});
onScopeDispose(() => { for (const dispose of referencePreviews.values()) dispose(); });
function bindMediaUrl(key: string, path: () => string | undefined, mime: () => string) {
  watch([visible, context, path, mime], async ([open, ctx, file, contentType], _, cleanup) => {
    mediaUrls.value[key] = "";
    if (!open || !ctx || !file) return;
    let active = true;
    const handle = ctx.files.acquireUrl?.(file, contentType);
    let objectUrl = "";
    cleanup(() => { active = false; handle?.release(); if (objectUrl) URL.revokeObjectURL(objectUrl); });
    try {
      const url = handle ? await handle.url : (objectUrl = URL.createObjectURL(new Blob([await ctx.files.read(file)], { type: contentType })));
      if (active) mediaUrls.value[key] = url;
      else if (objectUrl) URL.revokeObjectURL(objectUrl);
    } catch (cause) { if (active) showError(cause); }
  });
}
bindMediaUrl("source", () => source.value?.url, () => source.value?.mimeType ?? "video/mp4");
bindMediaUrl("first", () => prepared.value?.first, () => "image/jpeg");
bindMediaUrl("last", () => prepared.value?.last, () => "image/jpeg");
bindMediaUrl("clip", () => prepared.value?.clip, () => "video/mp4");
bindMediaUrl("result", () => result.value?.path, () => "video/mp4");
onScopeDispose(() => controller?.abort());

function showError(cause: unknown) {
  error.value = cause instanceof Error ? cause.message : "Không hoàn thành được thao tác video.";
  if (backgrounded && !visible.value) ElMessage.error(error.value);
}
async function run(label: string, action: (signal: AbortSignal) => Promise<void>) {
  if (busy.value) return;
  const task = controller = new AbortController();
  error.value = "";
  busy.value = true;
  stage.value = label;
  try { await action(task.signal); }
  catch (cause) { if (!task.signal.aborted) showError(cause); }
  finally { controller = undefined; busy.value = false; stage.value = ""; }
}
function stopWaiting() {
  controller?.abort();
  if (pending.value) error.value = "Đã dừng chờ. Kiểm tra lại cùng mã tác vụ để tiếp tục.";
}
function closeInBackground() {
  backgrounded = true;
  visible.value = false;
  ElMessage.info("Tác vụ vẫn chạy. Mở lại Tạo lại đoạn để xem tiến độ.");
}
function setSource(video?: Source) {
  source.value = video;
  duration.value = 0;
  sourceSize.value = { width: 0, height: 0 };
  start.value = end.value = playhead.value = 0;
}
function newEdit() {
  pending.value = replacement.value = result.value = undefined;
  prepared.value = undefined;
  receiptMissing.value = false;
  replacementDuration.value = 0;
  published.value = false;
  error.value = "";
}
function supportsRetake(model: NodeMediaModel) { return Object.values(videoRetakeModes(model)).some(Boolean); }
function rememberModel() { if (selectedModel.value) modelMemory.set(getNodeModelKey(selectedModel.value)); }
async function loadModels(fresh = false, signal?: AbortSignal) {
  if (modelsLoading.value) return;
  modelsLoading.value = true;
  modelsError.value = "";
  try {
    const catalog = await ai.getMediaModels(signal, fresh);
    models.value = catalog.filter(model => model.type === "video");
    const model = selectedModel.value ?? findNodeModel(models.value, props.preferredModel ?? "")
      ?? findNodeModel(models.value, modelMemory.get()) ?? models.value.find(supportsRetake) ?? models.value[0];
    modelKey.value = model ? getNodeModelKey(model) : "";
  } catch {
    if (!signal?.aborted) modelsError.value = "Không tải được danh sách mô hình video. Hãy bấm Tải lại mô hình.";
  } finally { modelsLoading.value = false; }
}
async function open(ctx = props.context, video = props.initialSource) {
  if (!ctx || visible.value) return;
  if (backgrounded && context.value?.directory === ctx.directory && context.value.canvasId === ctx.canvasId) {
    backgrounded = false;
    visible.value = true;
    return;
  }
  if (busy.value) return;
  backgrounded = false;
  context.value = ctx;
  newEdit();
  setSource(video);
  prompt.value = "";
  promptModel.value = [];
  extraReferences.value = [];
  canvasImages.value = [];
  keepAudio.value = true;
  models.value = [];
  modelKey.value = "";
  jobs.value = [];
  completedJobs.value = [];
  visible.value = true;
  await run("Đang tải mô hình và tác vụ…", async signal => {
    const [, entries] = await Promise.allSettled([loadModels(true, signal), readJobs(ctx.files)]);
    signal.throwIfAborted();
    if (entries.status === "fulfilled") {
      jobs.value = entries.value.map(item => item.job);
      completedJobs.value = entries.value.filter(item => item.completed).map(item => item.job.id);
    }
    if (entries.status === "rejected") throw entries.reason;
  });
}
async function readJobs(files: WorkspaceFiles) {
  const entries = await files.list(retakeDirectory).catch(cause => {
    if (retakeFileError(cause, "ENOENT")) return undefined;
    throw cause;
  });
  const records = entries?.entries.filter(entry => entry.type === "file" && /^(?:pending|done)[0-9a-f-]{36}\.json$/.test(entry.name)) ?? [];
  const reads = await Promise.allSettled(records.map(entry => files.readJson<VideoRetakeJob>(`${retakeDirectory}/${entry.name}`)));
  return reads.flatMap((item, index) => {
    if (item.status !== "fulfilled") return [];
    const job = item.value;
    const name = records[index]!.name;
    return job?.id === name.slice(-41, -5) && job.source?.url && job.request
      && Number.isFinite(job.start) && Number.isFinite(job.end) && job.start >= 0 && job.end > job.start ? [{ job, completed: name.startsWith("done") }] : [];
  });
}
function selectJob(id: string) {
  const job = jobs.value.find(item => item.id === id);
  if (!job) return;
  newEdit();
  setSource(job.source);
  start.value = job.start;
  end.value = job.end;
  pending.value = job;
  keepAudio.value = job.keepOriginalAudio;
  const directory = `${retakeDirectory}/${job.id}`;
  void Promise.resolve().then(() => { if (pending.value === job) prepared.value = paths(directory); });
  if (completedJobs.value.includes(job.id)) void resume();
}
function readVideo() {
  const video = player.value;
  if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
  duration.value = video.duration;
  sourceSize.value = { width: video.videoWidth, height: video.videoHeight };
  if (!pending.value) {
    if (!end.value || end.value > duration.value) {
      start.value = 0;
      end.value = Math.min(4, Math.floor(duration.value * 100) / 100);
    }
  }
}
function updateBoundary(side: "start" | "end", event: Event) {
  const value = (event.target as HTMLInputElement).valueAsNumber;
  if (!Number.isFinite(value)) return;
  if (side === "start") start.value = Math.max(0, Math.min(end.value - minimumRetakeLength, Math.max(end.value - maximumRetakeLength, value)));
  else end.value = Math.min(duration.value, Math.max(start.value + minimumRetakeLength, Math.min(start.value + maximumRetakeLength, value)));
  const video = player.value;
  if (video) { video.pause(); video.currentTime = side === "start" ? start.value : end.value; }
}
function syncPlayhead() { playhead.value = player.value?.currentTime ?? 0; }
function stopAtBoundary() {
  syncPlayhead();
  const video = player.value;
  if (video && stopAt !== undefined && video.currentTime >= stopAt) { video.pause(); stopAt = undefined; }
}
function playRange() {
  if (!player.value || !validRange.value) return;
  player.value.currentTime = start.value;
  stopAt = end.value;
  void player.value.play().catch(showError);
}
function previewJoin(time: number) {
  const video = mergedPlayer.value;
  if (!video) return;
  video.currentTime = Math.max(0, time - 1);
  void video.play().catch(showError);
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file || !context.value) return;
  if (!file.type.startsWith("video/") && !/\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(file.name)) {
    error.value = "Hãy chọn một tệp video.";
    return;
  }
  if (file.size > 100 * 1024 * 1024) { error.value = "Tệp tải lên tối đa 100 MB."; return; }
  const ctx = context.value;
  await run("Đang tải video lên…", async signal => {
    const url = await uploadNodeFile(ctx.files, "videoRetake", file);
    signal.throwIfAborted();
    setSource({ url, mimeType: file.type || "video/mp4", name: file.name });
  });
}
function addReferences(items: StudioReference[]) {
  const images = items.filter(item => item.mimeType.startsWith("image/"));
  extraReferences.value = [...new Map([...extraReferences.value, ...images].map(item => [item.path, item])).values()];
  if (images.length !== items.length) showError(new Error("Chỉ nhận tệp ảnh làm tham chiếu bổ sung."));
}
async function attachCharacter(image: StudioReference) {
  if (!hasCharacterLibrary.value || !visible.value || busy.value || pending.value) return;
  addReferences([image]);
  return referenceMentions.value.find(item => item.id === `extra:${image.path}`);
}
async function pickCharacter() {
  const origin = context.value;
  const image = await characterLibrary?.pick();
  if (image && context.value === origin) await attachCharacter(image);
}
function removeReference(path: string) {
  extraReferences.value = extraReferences.value.filter(item => item.path !== path);
}
async function uploadReferences(event: Event) {
  const input = event.target as HTMLInputElement;
  const files = [...input.files ?? []];
  input.value = "";
  const ctx = context.value;
  if (!ctx || !files.length || referencesLoading.value) return;
  referencesLoading.value = true;
  try {
    for (const file of files) {
      const mimeType = getMediaMimeType(file);
      if (!mimeType.startsWith("image/") || file.size > 100 * 1024 * 1024) throw new Error("Chọn tệp ảnh tối đa 100 MB.");
      const path = await uploadNodeFile(ctx.files, "videoRetakeReferences", file);
      if (visible.value && context.value === ctx) addReferences([{ path, mimeType, label: file.name }]);
    }
  } catch (cause) { showError(cause); }
  finally { referencesLoading.value = false; }
}
async function pickReference(multiple: boolean) {
  const ctx = context.value;
  if (!ctx?.pickAssets || referencesLoading.value) return;
  referencesLoading.value = true;
  try {
    const images = await ctx.pickAssets("image/*", multiple);
    if (!visible.value || context.value !== ctx) return;
    addReferences(images);
    return images[0];
  } catch (cause) { showError(cause); }
  finally { referencesLoading.value = false; }
}
async function selectPromptAsset() {
  const image = await pickReference(false);
  return referenceMentions.value.find(item => item.id === `extra:${image?.path}`);
}
async function loadCanvasImages() {
  const ctx = context.value;
  if (!ctx?.getCanvasImages || referencesLoading.value) return;
  referencesLoading.value = true;
  try {
    const images = await ctx.getCanvasImages();
    if (!visible.value || context.value !== ctx) return;
    canvasImages.value = images;
    if (!images.length) ElMessage.info("Chưa có ảnh đầu ra trên Canvas của dự án.");
  } catch (cause) { showError(cause); }
  finally { referencesLoading.value = false; }
}
function addCanvasReference(path: string) {
  const image = canvasImages.value.find(item => item.path === path);
  if (image) addReferences([image]);
}
function paths(directory: string): Prepared {
  return { directory, clip: `${directory}/selection.mp4`, first: `${directory}/first.jpg`, last: `${directory}/last.jpg` };
}
async function prepare(signal: AbortSignal) {
  if (prepared.value) return prepared.value;
  const ctx = context.value;
  const video = source.value;
  if (!ctx || !video || !validRange.value) throw new Error("Hãy chọn một đoạn hợp lệ từ 0,25 đến 30 giây.");
  const selection = { start: start.value, end: end.value };
  const directory = `${retakeDirectory}/${crypto.randomUUID()}`;
  for (const path of ["assets", retakeDirectory, directory]) {
    await ctx.files.mkdir(path).catch(cause => { if (!retakeFileError(cause, "EEXIST")) throw cause; });
    signal.throwIfAborted();
  }
  const assets = paths(directory);
  try {
    const ffmpeg = await createBrowserFfmpeg(ctx.directory, signal);
    await processVideo(ffmpeg, video.url, { action: "trim", videoPath: assets.clip, ...selection }, signal);
    await extractVideoBoundaries(ffmpeg, assets.clip, assets.first, assets.last, signal);
    prepared.value = assets;
    return assets;
  } catch (cause) {
    await Promise.allSettled([assets.clip, assets.first, assets.last].map(path => ctx.files.remove(path)));
    throw cause;
  }
}
function preparePreview() {
  return run("Đang cắt đoạn và trích hai khung hình…", async signal => { await prepare(signal); });
}
function pendingPath(id: string) { return `${retakeDirectory}/pending${id}.json`; }
async function submit() {
  const ctx = context.value, model = selectedModel.value, video = source.value, output = plan.value;
  const input = referenceInput.value;
  if (!ctx || !model || !video || !output || !input || referencesLoading.value || modelsLoading.value || modelsError.value || !prompt.value.trim()) return;
  const selection = { start: start.value, end: end.value };
  let missingReference = false;
  const instructions = getPromptText(promptModel.value, id => {
    const marker = referenceMentions.value.find(item => item.id === id)?.value;
    if (!marker) missingReference = true;
    return marker ?? "";
  }).trim();
  if (!instructions || instructions.length > 8000) { showError(new Error("Nhập yêu cầu sửa cảnh trong tối đa 8.000 ký tự.")); return; }
  const markers = new Set([...instructions.matchAll(promptReferencePattern)].map(([marker]) => marker));
  const mentions = referenceMentions.value.filter(item => markers.has(item.value));
  if (missingReference || mentions.length !== markers.size) { showError(new Error("Có tham chiếu không dùng được với cách gửi đã chọn. Hãy gõ @ để chọn lại.")); return; }
  const extraImages = extraReferences.value.map(({ path, mimeType }) => ({ path, mimeType }));
  const generationPrompt = [
    instructions,
    retakeOutputInstructions(length.value, sourceSize.value.width, sourceSize.value.height),
    referenceMentions.value.filter(item => markers.has(item.value) || item.id.startsWith("extra:"))
      .map(item => `${item.value}: ${item.name}`).join("\n"),
  ].filter(Boolean).join("\n\n");
  const keepOriginalAudio = keepAudio.value;
  const other = getModelFormValues(model, providerOptions.value);
  player.value?.pause();
  await run("Đang chuẩn bị đoạn và khung hình…", async signal => {
    const assets = await prepare(signal);
    const id = assets.directory.split("/").at(-1)!;
    let clip = assets.clip;
    if ((input === "clip" || input === "framesAndClip") && output.duration && Math.abs(output.duration - length.value) > 0.01) {
      clip = `${assets.directory}/reference${crypto.randomUUID()}.mp4`;
      const engine = await createBrowserFfmpeg(ctx.directory, signal);
      await processVideo(engine, video.url, { ...selection, action: "trim", videoPath: clip, stretchTo: output.duration }, signal);
    }
    signal.throwIfAborted();
    const request = { ...getNodeModelIdentity(model), directory: ctx.directory, outputDirectory: assets.directory,
      prompt: generationPrompt, other, ...output, ...videoRetakeReferences(input, output.mode, clip, assets.first, assets.last, extraImages),
      ...(model.audio === "optional" && keepOriginalAudio ? { generateAudio: false } : {}),
    };
    const job: VideoRetakeJob = { id, source: video, ...selection, keepOriginalAudio, request, canvasId: ctx.canvasId ?? null };
    if (confirmMediaCost) {
      stage.value = "Đang kiểm tra chi phí…";
      const confirmed = await confirmMediaCost({ providerId: model.providerId, providerLabel: model.providerLabel, mediaType: "video" },
        quoteSignal => ai.getMediaPrice({ ...job.request, mediaType: "video" }, quoteSignal), signal);
      if (!confirmed) return;
    }
    signal.throwIfAborted();
    await ctx.files.writeJson(pendingPath(id), job, true);
    jobs.value = [...jobs.value, job];
    pending.value = job;
    await processJob(job, ctx, signal, true);
  });
}
function resume(send = false) {
  const job = pending.value, ctx = context.value;
  if (!job || !ctx) return;
  return run("Đang kiểm tra tác vụ…", signal => processJob(job, ctx, signal, send));
}
function publishTargetMatches(ctx: Context, job: VideoRetakeJob) {
  return job.canvasId === undefined || job.canvasId === (ctx.canvasId ?? null);
}
const canPublish = computed(() => !!context.value?.addRetakeToCanvas && !!pending.value && publishTargetMatches(context.value, pending.value));
async function publishResult(ctx: Context, job: VideoRetakeJob, video: NodeVideoResult) {
  if (!ctx.addRetakeToCanvas || !publishTargetMatches(ctx, job)) return;
  await ctx.addRetakeToCanvas(video, job.id);
  published.value = true;
}
function retryPublish() {
  const ctx = context.value, job = pending.value, video = result.value;
  if (ctx && job && video) return run("Đang thêm bản ghép vào Canvas…", () => publishResult(ctx, job, video));
}
function openResultCanvas() {
  const job = pending.value;
  if (job && context.value?.openRetakeCanvas) {
    const openCanvas = context.value.openRetakeCanvas;
    return run("Đang mở Canvas bản ghép…", () => openCanvas(job.id));
  }
}
async function processJob(job: VideoRetakeJob, ctx: Context, signal: AbortSignal, send: boolean) {
  const folder = `${retakeDirectory}/${job.id}`;
  const completed = `${folder}/result.mp4`;
  const finish = async () => {
    signal.throwIfAborted();
    const video = result.value = { path: completed, mimeType: "video/mp4", mediaType: "video" };
    if (!completedJobs.value.includes(job.id)) completedJobs.value.push(job.id);
    try { await ctx.files.rename(pendingPath(job.id), `${retakeDirectory}/done${job.id}.json`); }
    catch (cause) { if (!retakeFileError(cause, "ENOENT") && !retakeFileError(cause, "EEXIST")) throw cause; }
    if (job.canvasId !== undefined) await publishResult(ctx, job, video);
    if (backgrounded && !visible.value) ElMessage.success("Đã ghép xong video.");
  };
  if ((await ctx.files.list(folder)).entries.some(entry => entry.name === "result.mp4" && entry.type === "file")) {
    await finish();
    return;
  }
  stage.value = "Đang chờ AI tạo lại đoạn…";
  receiptMissing.value = false;
  let terminal = false;
  const onStatus: NonNullable<Parameters<typeof ai.generateVideo>[2]>["onStatus"] = status => {
    receiptMissing.value = "receiptMissing" in status && status.receiptMissing === true;
    terminal = status.state === "failed" || status.state === "cancelled";
    if (receiptMissing.value) throw new Error("Máy chủ chưa ghi nhận yêu cầu. Có thể gửi lại với cùng mã tác vụ.");
    if (status.state === "interrupted" && status.resumable === false) {
      throw new Error("Nhà cung cấp chưa xác nhận kết quả. Hãy kiểm tra tác vụ trước khi gửi yêu cầu mới.");
    }
  };
  if (!replacement.value) {
    try {
      const results = send ? await ai.generateVideo({ ...job.request, directory: ctx.directory }, signal, { taskId: job.id, onStatus })
        : await ai.resumeMedia(ctx.directory, job.id, signal, { onStatus });
      const video = results.find(item => item.mediaType === "video");
      if (!video) throw new Error("Mô hình không trả về video.");
      replacement.value = video;
    } catch (cause) {
      if (terminal || (cause as { mediaTaskRejected?: boolean } | null)?.mediaTaskRejected) {
        await ctx.files.rename(pendingPath(job.id), `${folder}/failed.json`);
        jobs.value = jobs.value.filter(item => item.id !== job.id);
        pending.value = prepared.value = undefined;
      }
      throw cause;
    }
  }
  const engine = await createBrowserFfmpeg(ctx.directory, signal);
  const media = await probeMedia(engine, replacement.value.path, signal);
  const video = media.streams.find(stream => stream.codec_type === "video" && !stream.disposition?.attached_pic);
  const actual = Number(video?.duration) || Number(media.format.duration);
  if (!video || !Number.isFinite(actual) || actual <= 0) throw new Error("Không đọc được thời lượng đoạn AI trả về.");
  replacementDuration.value = actual;
  stage.value = "Đang ghép lại video hoàn chỉnh…";
  const temporary = `${folder}/merge${crypto.randomUUID()}.mp4`;
  try {
    await spliceVideo(engine, job.source.url, [{ path: replacement.value.path, start: job.start, end: job.end, duration: actual }], temporary, signal,
      { keepOriginalAudio: job.keepOriginalAudio });
    signal.throwIfAborted();
    try { await ctx.files.rename(temporary, completed); }
    catch (cause) { if (!retakeFileError(cause, "EEXIST")) throw cause; }
    await finish();
  } finally {
    await ctx.files.remove(temporary).catch(() => {});
  }
}
function saveResult() {
  const video = result.value;
  if (video && props.save) return run("Đang lưu video…", async () => { await props.save?.(video); });
}
defineExpose({ open, close: () => { visible.value = false; }, visible });
</script>

<style scoped lang="scss">
:global(.videoRetakeDialog.el-dialog) { display: flex; flex-direction: column; max-height: 92dvh; margin-bottom: 0; --el-dialog-padding-primary: clamp(12px, 2vw, 20px); }
:global(.videoRetakeDialog .el-dialog__body) { min-width: 0; min-height: 0; overflow-y: auto; }
:global(.videoRetakeDialog .el-dialog__footer) { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
:global(.videoRetakeDialog .el-dialog__footer .el-button) { margin-left: 0; }
.retakePanel { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
.retakeHeader { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding-bottom: 12px; border-bottom: 1px solid var(--el-border-color-lighter); }
.retakeHeader:has(.projectJobs) { grid-template-columns: minmax(0, 1fr) minmax(230px, 37%); align-items: end; }
.retakeLayout { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 16px; }
.retakeWaiting { grid-template-columns: minmax(0, 540px); justify-content: center; }
.retakeTools { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; align-content: start; }
.retakeCard { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 10px; padding: 12px; border: 1px solid var(--el-border-color-light); border-radius: 10px; }
.retakeComposer { display: flex; flex-direction: column; gap: 16px; padding: 16px; }
.retakeSectionHeading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 10px; }
.retakeSectionHeading > div { display: flex; align-items: center; gap: 7px; }
.retakeMeta { margin: 0; color: var(--el-text-color-secondary); font-size: 12px; }
.sourcePreview { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.sourceVideo, .zoomPlaceholder { display: block; width: 100%; height: clamp(134px, 20dvh, 174px); border-radius: 8px; object-fit: contain; background: #111318; }
.zoomPlaceholder { display: grid; place-items: center; padding: 12px; color: #e1e4ec; }
.zoomTarget > .sourceVideo { height: min(70dvh, 620px); }
.retakeGeneration details > summary { cursor: pointer; }
.retakeResult > video { width: 100%; max-height: 48dvh; background: #111318; border-radius: 10px; }
.sourceActions, .rangeControls, .retakeButtons { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.sourceActions > strong { flex: 1 1 12rem; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.sourceActions > :deep(.el-button) { margin-left: 0; }
.projectJobs { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 5px; }
.projectJobs select { width: 100%; min-width: 0; text-overflow: ellipsis; font: inherit; }
.timelineSection { display: grid; gap: 10px; }
.timeline { height: 46px; position: relative; margin-inline: 8px; }
.timelineOutside, .timelineSelection { position: absolute; inset-block: 0; pointer-events: none; }
.timelineOutside { left: 0; background: #131722aa; }
.timelineOutside.after { left: auto; right: 0; }
.timelineSelection { border-block: 2px solid var(--el-color-primary); background: #3490ff24; }
.playhead { position: absolute; inset-block: 0; border-left: 2px solid white; pointer-events: none; }
.timeline input { position: absolute; inset: 0 -8px; width: calc(100% + 16px); margin: 0; pointer-events: none; appearance: none; background: transparent; }
.timeline input::-webkit-slider-thumb { appearance: none; pointer-events: auto; width: 16px; height: 46px; border-radius: 5px; background: var(--el-color-primary); cursor: ew-resize; }
.timeline input::-moz-range-thumb { pointer-events: auto; width: 16px; height: 46px; border: 0; border-radius: 5px; background: var(--el-color-primary); cursor: ew-resize; }
.rangeControls input, .projectJobs select { padding: 5px 8px; border: 1px solid var(--el-border-color); color: var(--el-text-color-primary); background: var(--el-bg-color); border-radius: 6px; }
.rangeControls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.rangeControls label { display: flex; align-items: center; justify-content: space-between; gap: 5px; font-size: 12px; }
.rangeControls input { width: min(78px, 45%); min-width: 55px; font: inherit; }
.boundaryFrames { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.generationFields { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.boundaryFrames figure { display: grid; margin: 0; place-items: center; padding: 6px; background: var(--el-fill-color-light); border-radius: 8px; }
.boundaryFrames img { max-width: 100%; max-height: 94px; object-fit: contain; }
.generationFields label, .retakePrompt, .canvasImages { display: grid; gap: 5px; min-width: 0; }
.retakeReferences { display: grid; grid-template-columns: minmax(0, 1fr); gap: 9px; padding-top: 12px; border-top: 1px solid var(--el-border-color-lighter); }
.referenceList { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.referenceList li { position: relative; display: grid; gap: 4px; width: 75px; min-width: 0; }
.referenceList li > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--el-text-color-secondary); font-size: 12px; }
.referencePreview { display: grid; place-items: center; width: 100%; aspect-ratio: 1; padding: 0; border: 1px solid var(--el-border-color-lighter); border-radius: 7px; overflow: hidden; background: var(--el-fill-color-light); color: var(--el-text-color-secondary); cursor: zoom-in; }
.referencePreview:disabled { cursor: default; }
.referencePreview img { display: block; width: 100%; height: 100%; object-fit: cover; }
.removeReference { position: absolute; top: 3px; right: 3px; margin: 0; box-shadow: var(--el-box-shadow-light); }
.modelNote { color: var(--el-text-color-secondary); }
.retakePrompt { flex: 1; grid-template-rows: auto minmax(170px, 1fr); gap: 8px; }
.retakePrompt :deep(.promptInputWrap) { display: grid; margin: 0; min-width: 0; }
.retakePrompt :deep(.promptInput) { min-width: 0; padding: 9px; border: 1px solid var(--el-border-color-light); border-radius: 8px; }
.retakePrompt :deep(.promptInput:focus-within) { border-color: var(--el-color-primary); }
.retakePrompt :deep(.chat-rich-text) { min-height: 100% !important; }
.retakePrompt :deep(.chat-placeholder-wrap) { box-sizing: border-box; padding: 9px; }
.retakeStatus, .retakeError { margin: 0; }
.retakeError { color: var(--el-color-danger); overflow-wrap: anywhere; }
.retakeResult { display: grid; gap: 12px; }
.retakeButtons :deep(.el-button), .rangeControls :deep(.el-button) { margin-left: 0; }
@media (max-width: 760px) {
  .retakeLayout, .retakeHeader:has(.projectJobs) { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 455px) {
  .rangeControls label { display: grid; }
  .rangeControls input { width: 100%; min-width: 0; }
  .sourceActions > strong { flex-basis: 100%; }
}
</style>
