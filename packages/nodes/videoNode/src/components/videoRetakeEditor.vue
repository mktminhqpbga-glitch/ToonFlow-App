<template>
  <el-button v-if="trigger" @click="open()">Tạo lại đoạn</el-button>
  <el-dialog v-model="visible" class="videoRetakeDialog" title="Tạo lại đoạn video" width="min(960px, calc(100vw - 24px))" top="4vh" appendToBody destroyOnClose
    :closeOnClickModal="false" :closeOnPressEscape="!busy" :showClose="!busy">
    <div class="retakePanel">
      <header class="sourceActions">
        <strong v-if="source">{{ source.name || source.url.split('/').at(-1) }}</strong>
        <slot v-if="!busy && !pending && !result" name="alternate" />
        <el-button v-if="allowUpload" :disabled="busy || !!pending" @click="fileInput?.click()">{{ source ? 'Đổi video' : 'Tải video lên' }}</el-button>
        <input ref="fileInput" type="file" accept="video/*" hidden @change="upload" />
        <label v-if="jobs.length">Tác vụ trong dự án
          <select :disabled="busy" :value="pending?.id ?? ''" @change="selectJob(($event.target as HTMLSelectElement).value)">
            <option value="" :disabled="!!pending">Chọn tác vụ đang chờ hoặc bản ghép</option>
            <option v-for="job in jobs" :key="job.id" :value="job.id">{{ completedJobs.includes(job.id) ? 'Đã ghép' : 'Đang xử lý' }} · {{ job.source.name || job.source.url.split('/').at(-1) }} · {{ job.start.toFixed(2) }}–{{ job.end.toFixed(2) }} giây</option>
          </select>
        </label>
      </header>
      <div v-if="error || preview.error.value" class="retakeError" role="alert">{{ error || preview.error.value }}</div>
      <p v-if="stage || preview.preparing.value" role="status" class="retakeStatus">{{ stage || 'Đang chuẩn bị bản xem trước…' }}</p>

      <section v-if="result" class="retakeResult" aria-label="Bản ghép">
        <video ref="mergedPlayer" :src="mediaUrls.result" controls playsinline />
        <div class="retakeButtons">
          <el-button @click="previewJoin(start)">Xem điểm nối đầu</el-button>
          <el-button @click="previewJoin(end)">Xem điểm nối cuối</el-button>
          <a v-if="mediaUrls.result" :href="mediaUrls.result" download="videoDaGhep.mp4">Tải video hoàn chỉnh</a>
          <el-button v-if="canSave" type="primary" :loading="busy" @click="saveResult">{{ saveLabel }}</el-button>
          <el-button :disabled="busy" @click="newEdit">Chỉnh đoạn khác</el-button>
        </div>
      </section>

      <template v-else-if="source">
        <video v-if="preview.src.value" ref="player" :src="preview.src.value" controls playsinline preload="metadata"
          @loadedmetadata="readVideo" @timeupdate="stopAtBoundary" @seeking="syncPlayhead" @error="preview.handleError" />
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
            <span>{{ length.toFixed(2) }} giây được chọn</span>
            <el-button :disabled="!validRange || busy" @click="playRange">Xem đoạn chọn</el-button>
          </div>
        </section>

        <section v-if="prepared" class="boundaryFrames" aria-label="Ảnh đầu và ảnh cuối">
          <figure><img v-if="mediaUrls.first" :src="mediaUrls.first" alt="Khung hình đầu của đoạn đã cắt" /><figcaption><a v-if="mediaUrls.first" :href="mediaUrls.first" download="khungDau.jpg">Tải khung đầu</a></figcaption></figure>
          <figure><img v-if="mediaUrls.last" :src="mediaUrls.last" alt="Khung hình cuối của đoạn đã cắt" /><figcaption><a v-if="mediaUrls.last" :href="mediaUrls.last" download="khungCuoi.jpg">Tải khung cuối</a></figcaption></figure>
          <a v-if="mediaUrls.clip" :href="mediaUrls.clip" download="doanGoc.mp4">Tải đoạn gốc đã cắt</a>
        </section>

        <template v-if="!pending">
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
          <p v-if="plan" class="retakeStatus">{{ plan.duration ? `Mô hình tạo ${plan.duration} giây cho vùng chọn ${length.toFixed(2)} giây.` : 'Mô hình tự quyết định thời lượng clip.' }} Bản ghép giữ thời lượng video gốc.</p>
          <div class="retakePrompt"><span>Bạn muốn sửa gì trong cảnh này?</span>
            <promptInput v-model="promptModel" v-model:text="prompt" :references="referenceMentions" :materials="[]" :disabled="busy"
              ariaLabel="Bạn muốn sửa gì trong cảnh này?" placeholder="Mô tả phần cần sửa. Gõ @ để chèn đoạn gốc hoặc khung hình." />
          </div>
          <el-checkbox v-model="keepAudio" :disabled="busy">Giữ âm thanh gốc</el-checkbox>
          <el-checkbox v-if="needsTimingApproval" v-model="timingApproved" :disabled="busy">Đồng ý khớp thời lượng bằng cách đổi tốc độ đoạn mới</el-checkbox>
        </template>
        <p v-else-if="replacement && replacementDuration" class="retakeStatus">AI trả về {{ replacementDuration.toFixed(2) }} giây cho vùng chọn {{ length.toFixed(2) }} giây. Xác nhận để đổi tốc độ và ghép lại.</p>
      </template>
    </div>
    <template #footer>
      <el-button v-if="busy" @click="stopWaiting">Dừng chờ</el-button>
      <el-button v-else @click="visible = false">Đóng</el-button>
      <template v-if="!result && !pending">
        <el-button :disabled="busy || !validRange || !!prepared" @click="preparePreview">Xem khung đầu/cuối</el-button>
        <el-button type="primary" :disabled="busy || modelsLoading || !!modelsError || !validRange || !plan || !prompt.trim() || (needsTimingApproval && !timingApproved)" @click="submit">Tạo lại và ghép</el-button>
      </template>
      <template v-else-if="pending && !result && !busy">
        <el-button @click="newEdit">Chọn đoạn khác</el-button>
        <el-button v-if="receiptMissing" type="primary" @click="resume(true)">Gửi lại cùng mã</el-button>
        <el-button v-else-if="replacement" type="primary" @click="resume(false, true)">Khớp thời lượng và ghép</el-button>
        <el-button v-else type="primary" @click="resume()">Kiểm tra và tiếp tục</el-button>
      </template>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, inject, onScopeDispose, ref, shallowRef, watch } from "vue";
import { ElButton, ElCheckbox, ElDialog, ElOption, ElSelect } from "element-plus";
import { createBrowserFfmpeg } from "@toonflow/ffmpeg/browser";
import { findNodeModel, getNodeModelIdentity, getNodeModelKey, useNodeAi, useNodeModelMemory, type NodeMediaModel, type NodeVideoResult } from "@toonflow/nodes-scaffold/nodeAi";
import { uploadNodeFile, type WorkspaceFiles } from "@toonflow/nodes-scaffold/workspaceFiles";
import { useMediaPreview } from "@toonflow/node-shared/mediaPreview";
import { probeMedia } from "@toonflow/node-shared/mediaCommands";
import modelForm from "@toonflow/node-shared/modelForm";
import modelSelect from "@toonflow/node-shared/modelSelect";
import promptInput from "@toonflow/node-shared/promptInput";
import { getPromptText, promptReferencePattern } from "@toonflow/node-shared/promptText";
import type { ReferenceMention } from "@toonflow/node-shared/useNodeReferences";
import { getModelFormValues } from "@toonflow/node-shared/useModelForm";
import type { ConfirmMediaCost } from "@toonflow/node-shared/useNodeGeneration";
import { extractVideoBoundaries, processVideo, spliceVideo } from "../videoProcessing";
import { maximumRetakeLength, minimumRetakeLength, retakeDirectory, retakeFileError, retakeTimingNeedsConfirmation,
  videoRetakeModes, videoRetakePlan, videoRetakeReferenceOrder, videoRetakeReferences, type VideoRetakeInput, type VideoRetakeJob } from "../videoRetake";
import videoFilmstrip from "./videoFilmstrip.vue";

type Source = VideoRetakeJob["source"];
type Context = { directory: string; files: WorkspaceFiles };
type Prepared = { directory: string; clip: string; first: string; last: string };
type PromptModel = NonNullable<InstanceType<typeof promptInput>["$props"]["modelValue"]>;
const props = defineProps<{ context?: Context; initialSource?: Source; preferredModel?: string; trigger?: boolean; allowUpload?: boolean; canSave?: boolean; saveLabel?: string; save?: (result: NodeVideoResult) => void | Promise<void> }>();
const ai = useNodeAi({ onModelsChanged: () => { if (visible.value && !busy.value) return loadModels(); } });
const modelMemory = useNodeModelMemory("video");
const openModelSettings = inject<((panel: string) => void) | undefined>("openSettingsPanel", undefined);
const confirmMediaCost = inject<ConfirmMediaCost | undefined>("confirmMediaCost", undefined);
const visible = ref(false);
const context = shallowRef<Context>();
const source = shallowRef<Source>();
const fileInput = ref<HTMLInputElement>();
const player = ref<HTMLVideoElement>();
const mergedPlayer = ref<HTMLVideoElement>();
const duration = ref(0);
const start = ref(0);
const end = ref(0);
const playhead = ref(0);
const aspect = ref(0);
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
const mediaUrls = ref<Record<string, string>>({});
let controller: AbortController | undefined;
let stopAt: number | undefined;

const inputLabels = { frames: "Hai khung hình đầu/cuối", framesAndClip: "Hai khung hình và đoạn gốc", clip: "Đoạn video gốc", firstImage: "Ảnh khung hình đầu" };
const inputOrder = ["framesAndClip", "frames", "clip", "firstImage"] as const;
const length = computed(() => end.value - start.value);
const validRange = computed(() => duration.value > 0 && start.value >= 0 && end.value <= duration.value
  && length.value >= minimumRetakeLength - 0.000001 && length.value <= maximumRetakeLength + 0.000001);
const selectedModel = computed(() => findNodeModel(models.value, modelKey.value));
const referenceModes = computed(() => selectedModel.value && videoRetakeModes(selectedModel.value));
const availableInputs = computed(() => inputOrder.filter(input => referenceModes.value?.[input]));
const referenceMentions = computed<ReferenceMention[]>(() => {
  const input = referenceInput.value;
  const mode = input && referenceModes.value?.[input];
  if (!input || !mode) return [];
  return videoRetakeReferenceOrder(input, mode).map((reference, index) => {
    const video = reference.type === "video";
    const first = reference.type === "firstFrame" || (reference.type === "image" && reference.index === 0);
    const id = video ? "clip" : first ? "first" : "last";
    const name = video ? "Đoạn video gốc" : first ? "Khung hình đầu" : "Khung hình cuối";
    return { id, name, value: `{{ref ${index + 1}}}`, dataType: video ? "VIDEO" : "IMAGE", avatar: video ? undefined : mediaUrls.value[id] };
  });
});
const plan = computed(() => selectedModel.value && validRange.value && referenceInput.value ? videoRetakePlan(selectedModel.value, length.value, aspect.value, referenceInput.value) : undefined);
const needsTimingApproval = computed(() => !!plan.value?.duration && retakeTimingNeedsConfirmation(length.value, plan.value.duration));
const timingApproved = ref(false);
const preview = useMediaPreview(() => mediaUrls.value.source, "video");

watch(availableInputs, options => {
  if (!referenceInput.value || !options.includes(referenceInput.value)) referenceInput.value = options[0] ?? "";
});
watch(selectedModel, model => { providerOptions.value = model ? getModelFormValues(model, {}) : {}; });
watch([start, end, source], () => { prepared.value = undefined; stopAt = undefined; });
watch([start, end, modelKey, referenceInput], () => { timingApproved.value = false; });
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
function setSource(video?: Source) {
  source.value = video;
  duration.value = 0;
  start.value = end.value = playhead.value = 0;
}
function newEdit() {
  pending.value = replacement.value = result.value = undefined;
  prepared.value = undefined;
  receiptMissing.value = false;
  replacementDuration.value = 0;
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
  if (!ctx || visible.value || busy.value) return;
  context.value = ctx;
  newEdit();
  setSource(video);
  prompt.value = "";
  promptModel.value = [];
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
  aspect.value = video.videoWidth / video.videoHeight;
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
  if (!ctx || !model || !video || !output || !input || modelsLoading.value || modelsError.value || !prompt.value.trim() || (needsTimingApproval.value && !timingApproved.value)) return;
  const selection = { start: start.value, end: end.value };
  const instructions = getPromptText(promptModel.value, id => referenceMentions.value.find(item => item.id === id)?.value ?? "").trim();
  if (!instructions || instructions.length > 8000) { showError(new Error("Nhập yêu cầu sửa cảnh trong tối đa 8.000 ký tự.")); return; }
  const markers = new Set([...instructions.matchAll(promptReferencePattern)].map(([marker]) => marker));
  const mentions = referenceMentions.value.filter(item => markers.has(item.value));
  if (mentions.length !== markers.size) { showError(new Error("Có tham chiếu không dùng được với cách gửi đã chọn. Hãy gõ @ để chọn lại.")); return; }
  const generationPrompt = mentions.length ? `${instructions}\n\n${mentions.map(item => `${item.value} là ${item.name.toLocaleLowerCase("vi")}.`).join("\n")}` : instructions;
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
      prompt: generationPrompt, other, ...output, ...videoRetakeReferences(input, output.mode, clip, assets.first, assets.last),
      ...(model.audio === "optional" && keepOriginalAudio ? { generateAudio: false } : {}),
    };
    const job: VideoRetakeJob = { id, source: video, ...selection, keepOriginalAudio, request };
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
    await processJob(job, ctx, signal, true, false);
  });
}
function resume(send = false, approveTiming = false) {
  const job = pending.value, ctx = context.value;
  if (!job || !ctx) return;
  return run("Đang kiểm tra tác vụ…", signal => processJob(job, ctx, signal, send, approveTiming));
}
async function processJob(job: VideoRetakeJob, ctx: Context, signal: AbortSignal, send: boolean, approveTiming: boolean) {
  const folder = `${retakeDirectory}/${job.id}`;
  const completed = `${folder}/result.mp4`;
  const finish = async () => {
    signal.throwIfAborted();
    result.value = { path: completed, mimeType: "video/mp4", mediaType: "video" };
    if (!completedJobs.value.includes(job.id)) completedJobs.value.push(job.id);
    try { await ctx.files.rename(pendingPath(job.id), `${retakeDirectory}/done${job.id}.json`); }
    catch (cause) { if (!retakeFileError(cause, "ENOENT") && !retakeFileError(cause, "EEXIST")) throw cause; }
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
  const actual = Number(video?.duration ?? media.format.duration);
  if (!video || !Number.isFinite(actual) || actual <= 0) throw new Error("Không đọc được thời lượng đoạn AI trả về.");
  replacementDuration.value = actual;
  if (!approveTiming && retakeTimingNeedsConfirmation(job.request.duration ?? job.end - job.start, actual)) return;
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
:global(.videoRetakeDialog.el-dialog) { display: flex; flex-direction: column; max-height: 92dvh; margin-bottom: 0; }
:global(.videoRetakeDialog .el-dialog__body) { min-height: 0; overflow: auto; }
:global(.videoRetakeDialog .el-dialog__footer) { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
:global(.videoRetakeDialog .el-dialog__footer .el-button) { margin-left: 0; }
.retakePanel { display: grid; gap: 14px; }
.retakePanel > video { width: 100%; max-height: min(29dvh, 260px); background: #111318; border-radius: 10px; }
.retakeResult > video { width: 100%; max-height: 48dvh; background: #111318; border-radius: 10px; }
.sourceActions, .rangeControls, .retakeButtons { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.sourceActions > strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.sourceActions select { max-width: 100%; }
.timelineSection { display: grid; gap: 10px; }
.timeline { height: 58px; position: relative; margin-inline: 8px; }
.timelineOutside, .timelineSelection { position: absolute; inset-block: 0; pointer-events: none; }
.timelineOutside { left: 0; background: #131722aa; }
.timelineOutside.after { left: auto; right: 0; }
.timelineSelection { border-block: 2px solid var(--el-color-primary); background: #3490ff24; }
.playhead { position: absolute; inset-block: 0; border-left: 2px solid white; pointer-events: none; }
.timeline input { position: absolute; inset: 0 -8px; width: calc(100% + 16px); margin: 0; pointer-events: none; appearance: none; background: transparent; }
.timeline input::-webkit-slider-thumb { appearance: none; pointer-events: auto; width: 16px; height: 58px; border-radius: 5px; background: var(--el-color-primary); cursor: ew-resize; }
.timeline input::-moz-range-thumb { pointer-events: auto; width: 16px; height: 58px; border: 0; border-radius: 5px; background: var(--el-color-primary); cursor: ew-resize; }
.rangeControls input, .sourceActions select { padding: 5px 8px; border: 1px solid var(--el-border-color); color: var(--el-text-color-primary); background: var(--el-bg-color); border-radius: 6px; }
.rangeControls input { width: 78px; margin-left: 5px; }
.boundaryFrames, .generationFields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.boundaryFrames figure { display: grid; margin: 0; place-items: center; padding: 6px; background: var(--el-fill-color-light); border-radius: 8px; }
.boundaryFrames img { max-width: 100%; max-height: 94px; object-fit: contain; }
.generationFields label, .retakePrompt { display: grid; gap: 5px; min-width: 0; }
.modelNote { color: var(--el-text-color-secondary); }
.retakePrompt :deep(.promptInputWrap) { margin: 0; }
.retakeStatus, .retakeError { margin: 0; }
.retakeError { color: var(--el-color-danger); overflow-wrap: anywhere; }
.retakeResult { display: grid; gap: 12px; }
.retakeButtons :deep(.el-button), .rangeControls :deep(.el-button) { margin-left: 0; }
@media (max-width: 600px) { .generationFields { grid-template-columns: minmax(0, 1fr); } }
</style>
