<template>
  <section class="mediaStudio" :aria-label="title">
    <header class="studioHeader"><div><h1>{{ title }}</h1><p>Biến mô tả thành {{ kind === 'image' ? 'hình ảnh' : 'video' }} bằng mô hình đã cài trong Toonflow.</p></div><div class="studioHeaderActions"><el-button :icon="IconRefresh" :loading="modelsLoading" @click="loadModels">Làm mới</el-button></div></header>
    <el-alert v-if="error" :title="error" type="error" showIcon :closable="false" />
    <div class="studioColumns">
      <section class="studioComposer" aria-label="Tạo nội dung"><el-card shadow="never"><template #header><div class="studioCardHeading"><span><icon-sparkles :size="19" />Tạo {{ kind === 'image' ? 'ảnh mới' : 'video mới' }}</span></div></template>
        <form @submit.prevent="submit" @dragover.prevent @drop.prevent="dropFiles">
          <div class="promptHeading"><label class="fieldLabel">Mô tả ý tưởng <span>*</span></label><el-button size="small" plain :disabled="busy || !draft.prompt.trim()" :icon="IconSparkles" @click="writerVisible = true">Viết prompt</el-button></div>
          <el-input v-model="draft.prompt" type="textarea" :rows="6" :maxlength="200000" showWordLimit resize="vertical" :disabled="busy || !ready" :placeholder="kind === 'image' ? 'Mô tả bối cảnh, nhân vật, ánh sáng và phong cách bạn muốn tạo…' : 'Mô tả cảnh quay, chuyển động, hành động và không khí video…'" @change="savePrompt" />
          <section v-if="incomingPrompt" class="promptTransfer"><strong>{{ incomingPrompt.title || 'Prompt từ thư viện' }}</strong><p>Nháp hiện tại được giữ nguyên. Bạn có thể xem và áp dụng mẫu mới.</p><details><summary>Xem prompt mới</summary><p class="incomingText">{{ incomingPrompt.prompt }}</p></details><div class="resultActions"><el-button size="small" type="primary" :disabled="busy || !ready" @click="applyIncoming">Áp dụng mẫu</el-button><el-button size="small" @click="skipIncoming">Giữ nháp hiện tại</el-button></div></section>
          <details v-if="draft.promptHistory.length" class="promptTransfer"><summary>Lịch sử nháp ({{ draft.promptHistory.length }}/5)</summary><div v-for="version in draft.promptHistory" :key="version.savedAt" class="draftVersion"><details><summary>{{ formatDate(version.savedAt) }}</summary><p class="incomingText">{{ version.prompt }}</p></details><el-button size="small" :disabled="busy" @click="restorePrompt(version.prompt)">Dùng bản này</el-button></div></details>
          <p v-if="selected" class="fieldHint">Đang dùng {{ selected.providerLabel }} · {{ selected.label }}</p>
          <div class="studioOptions"><label v-if="kind === 'video'" class="fieldLabel">Thời lượng video<el-select v-model="draft.duration" :disabled="busy" placeholder="Mặc định của mô hình" @change="persist"><el-option label="Mặc định của mô hình" value="" /><el-option v-for="item in durations" :key="item" :label="`${item} giây`" :value="item" /></el-select></label><label v-if="kind === 'video'" class="fieldLabel">Độ phân giải<el-select v-model="draft.size" :disabled="busy" @change="persist"><el-option label="Mặc định của mô hình" value="" /><el-option v-for="item in sizes" :key="item" :label="item" :value="item" /></el-select></label></div>
          <details class="studioAdvanced"><summary>Cài đặt nâng cao</summary><label class="fieldLabel">Mô hình {{ kind === 'image' ? 'ảnh' : 'video' }}<el-select v-model="draft.model" filterable :disabled="busy" placeholder="Chọn mô hình" @change="persist"><el-option v-for="item in models" :key="modelKey(item)" :label="`${item.providerLabel} · ${item.label}`" :value="modelKey(item)" /></el-select></label>
            <div class="studioOptions"><label class="fieldLabel">Tỷ lệ khung hình<el-select v-model="draft.ratio" :disabled="busy" @change="persist"><el-option label="Mặc định của mô hình" value="" /><el-option v-for="item in ratios" :key="item" :label="item" :value="item" /></el-select></label><label v-if="kind === 'image'" class="fieldLabel">Độ phân giải<el-select v-model="draft.size" :disabled="busy" @change="persist"><el-option label="Mặc định của mô hình" value="" /><el-option v-for="item in sizes" :key="item" :label="item === 'auto' ? 'Tự động' : item" :value="item" /></el-select></label></div>
            <label v-if="kind === 'video'" class="fieldLabel">Chế độ tham chiếu<el-select :modelValue="JSON.stringify(draft.mode)" :disabled="busy" @update:modelValue="value => { draft.mode = JSON.parse(value); }" @change="persist"><el-option v-for="item in modes" :key="JSON.stringify(item.value)" :value="JSON.stringify(item.value)" :label="item.label" /></el-select></label>
            <modelForm v-model="draft.other" :rules="selected?.rules" :disabled="busy" @update:modelValue="persist" />
            <div class="studioOptions"><label class="fieldLabel">Số tác vụ tạo mỗi lần<el-input-number v-model="draft.count" :min="1" :max="100" :disabled="busy" @change="persist" /></label><label class="fieldLabel">Số yêu cầu chạy cùng lúc<el-select v-model="draft.queueLimit" :disabled="busy" @change="changeQueueLimit"><el-option v-for="limit in 10" :key="limit" :value="limit" :label="String(limit)" /></el-select></label></div><el-checkbox v-model="draft.batch" :disabled="busy" @change="persist">Mỗi dòng prompt là một tác vụ riêng</el-checkbox>
            <el-button v-if="context.openSettings" size="small" @click="context.openSettings('mediaModel')">Mở cài đặt mô hình</el-button>
          </details>
          <el-alert v-if="!modelsLoading && !selected" title="Chưa có mô hình sẵn sàng" description="Chọn mô hình trong Cài đặt nâng cao hoặc kiểm tra kết nối trong cài đặt ứng dụng." type="warning" :closable="false" showIcon />
          <div class="referenceHeading"><label class="fieldLabel">Ảnh và tài liệu tham chiếu</label><span>{{ references.length }} tệp</span></div>
          <div class="referenceArea"><div v-for="(item, index) in references" :key="item.path" class="referenceItem"><studioPreview :context="context" :media="item" :label="item.label" compact /><small :title="item.label">{{ index + 1 }}. {{ item.label }}</small><el-button v-if="draft.references.some(ref => ref.path === item.path)" circle size="small" :icon="IconX" :disabled="busy" :aria-label="`Bỏ ${item.label}`" @click="removeReference(item.path)" /><small v-else>Từ Canvas</small></div><button type="button" class="referenceAdd" :disabled="busy || !ready" @click="fileInput?.click()"><icon-plus :size="21" /><span>Tải tệp lên</span></button></div>
          <div class="referenceActions"><el-button size="small" :disabled="busy || !ready" @click="pickAssets">Chọn từ kho</el-button><el-button v-if="context.openPromptLibrary" size="small" :disabled="busy" @click="openLibrary">Thư viện prompt</el-button><el-button v-if="kind === 'image' && currentResult" size="small" :disabled="busy" @click="useReference(currentResult)">Dùng ảnh hiện tại làm tham chiếu</el-button></div>
          <p class="fieldHint">Kéo thả ảnh, video hoặc tệp .txt vào khung này. Mỗi tác vụ được gửi lại đầy đủ phong cách và tham chiếu.</p>
          <input ref="fileInput" hidden type="file" multiple accept="image/*,video/*,.txt,text/plain" @change="chooseFiles" />
          <details class="studioAdvanced"><summary>Phong cách và ngữ cảnh</summary><label class="fieldLabel">Tài liệu phong cách dùng cho mọi tác vụ<el-input v-model="draft.style" type="textarea" :rows="4" :disabled="busy" @change="persist" /></label><p class="fieldHint">Nội dung .txt được đọc và đặt trước yêu cầu tạo; không giả định AI nhớ tác vụ trước.</p></details>
          <p class="fieldHint" role="status">{{ runningCount }} đang chạy · {{ waitingCount }} đang chờ</p>
          <div class="studioEstimate"><el-button size="small" :loading="quoting" :disabled="busy || !selected || !draft.prompt.trim()" @click="estimate">Xem chi phí dự kiến</el-button><span>{{ quote?.price || 'Chi phí thực tế theo nhà cung cấp.' }}</span><small v-if="quote?.tips">{{ quote.tips }}</small></div>
          <div class="studioSubmit"><el-button type="primary" nativeType="submit" size="large" :icon="IconSparkles" :loading="busy" :disabled="!ready || !selected || !draft.prompt.trim()">{{ busy ? 'Đang thêm tác vụ…' : 'Thêm vào hàng chờ' }}</el-button></div>
        </form>
      </el-card></section>
      <section class="studioResults" aria-label="Kết quả và lịch sử"><el-card shadow="never"><template #header><div class="studioCardHeading"><span><icon-photo-scan v-if="kind === 'image'" :size="19" /><icon-player-play v-else :size="19" />Kết quả</span><el-tag size="small">{{ jobs.length }} tác vụ</el-tag></div></template>
        <div v-if="selectedJob" class="resultCard"><div class="resultMeta"><el-tag :type="statusTag(selectedJob.state)" size="small">{{ stateLabels[selectedJob.state] }}</el-tag><time>{{ formatDate(selectedJob.createdAt) }}</time></div>
          <studioPreview v-if="currentResult" :key="currentResult.path" :context="context" :media="currentResult" :label="selectedJob.prompt" large />
          <div v-else class="resultPlaceholder"><icon-loader-2 v-if="selectedJob.state === 'running'" :size="34" class="spinning" /><icon-alert-circle v-else-if="selectedJob.error" :size="34" /><icon-sparkles v-else :size="34" /><span>{{ stateLabels[selectedJob.state] }}</span></div>
          <div v-if="selectedJob.results.length > 1" class="resultChoices"><el-button v-for="(result, index) in selectedJob.results" :key="result.path" size="small" :type="result.path === currentResult?.path ? 'primary' : 'default'" @click="resultIndex = index">Kết quả {{ index + 1 }}</el-button></div>
          <p class="jobPrompt">{{ selectedJob.prompt }}</p><small>{{ selectedJob.modelLabel }} · {{ selectedJob.request.ratio || 'Tỷ lệ mặc định' }} · {{ selectedJob.request.resolution || selectedJob.request.size || 'Độ phân giải mặc định' }}{{ selectedJob.request.duration ? ` · ${selectedJob.request.duration} giây` : '' }}</small>
          <details class="studioAdvanced"><summary>Thông tin tác vụ</summary><p>Mã tra cứu: <code>{{ selectedJob.id }}</code></p><p v-if="selectedJob.finishedAt">Thời gian xử lý: {{ Math.max(0, Math.round((selectedJob.finishedAt - (selectedJob.startedAt || selectedJob.createdAt)) / 1000)) }} giây</p><p class="jobPrompt">{{ selectedJob.request.prompt }}</p></details>
          <p v-if="selectedJob.error" class="studioError" role="alert">{{ selectedJob.error }}</p>
          <div class="resultActions"><el-button v-if="currentResult" :icon="IconFolderPlus" @click="context.saveAsset(currentResult)">Lưu vào thư viện</el-button><el-button v-if="currentResult" :icon="IconLayoutDashboard" @click="sendToCanvas([currentResult])">Đưa vào Canvas</el-button><el-button size="small" @click="reuseJob(selectedJob)">Lấy lại prompt và thông số</el-button><el-button v-if="['pending','running','interrupted'].includes(selectedJob.state)" type="danger" plain @click="cancel(selectedJob)">Hủy tác vụ</el-button><el-button v-if="selectedJob.state === 'interrupted'" :disabled="busy" @click="recover(selectedJob)">Kiểm tra lại</el-button><el-button v-if="['failed','cancelled'].includes(selectedJob.state)" :disabled="busy" @click="retry(selectedJob)">Chạy lại</el-button></div>
        </div><el-empty v-else description="Kết quả mới sẽ xuất hiện tại đây" :imageSize="110" />
      </el-card><el-card class="studioHistory" shadow="never"><template #header><div class="studioCardHeading"><span><icon-history :size="19" />Lịch sử tác vụ</span><el-select v-model="historyFilter" size="small" aria-label="Lọc lịch sử"><el-option label="Tất cả tác vụ" value="all" /><el-option v-for="(label, state) in stateLabels" :key="state" :label="label" :value="state" /></el-select></div></template>
        <div class="taskList"><button v-for="job in visibleJobs" :key="job.id" type="button" class="taskRow" :class="{ selected: selectedJob?.id === job.id }" @click="selectJob(job)"><span class="taskIcon"><icon-photo v-if="kind === 'image'" :size="19" /><icon-video v-else :size="19" /></span><span class="taskDescription"><strong>{{ job.prompt }}</strong><small>{{ formatDate(job.createdAt) }}</small><small>{{ job.modelLabel }}</small></span><el-tag :type="statusTag(job.state)" size="small">{{ stateLabels[job.state] }}</el-tag></button></div><el-empty v-if="!visibleJobs.length" description="Chưa có tác vụ phù hợp" :imageSize="84" /><el-button v-if="filteredJobs.length > shown" text @click="shown += 20">Xem thêm lịch sử</el-button>
      </el-card></section>
    </div>
    <el-dialog v-model="writerVisible" title="Viết prompt" width="min(680px,95vw)" appendToBody><label class="fieldLabel">Mô hình văn bản<el-select v-model="draft.textModel" :disabled="busy" @change="persist"><el-option v-for="item in textModels" :key="modelKey(item)" :label="`${item.providerLabel} · ${item.label}`" :value="modelKey(item)" /></el-select></label><label class="fieldLabel">Yêu cầu viết lại prompt<el-input v-model="draft.instructions" type="textarea" :rows="6" :disabled="busy" @change="persist" /></label><p class="fieldHint">Gửi lại ý tưởng gốc, phong cách, tài liệu .txt và ảnh tham chiếu. Kết quả chỉ thay prompt khi bạn bấm viết lại.</p><template #footer><el-button @click="writerVisible = false">Đóng</el-button><el-button type="primary" :loading="busy" :disabled="!draft.textModel || !draft.prompt.trim()" @click="rewrite">Viết lại prompt</el-button></template></el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onScopeDispose, reactive, ref, shallowRef, watch } from "vue";
import { ElAlert, ElButton, ElCard, ElCheckbox, ElDialog, ElEmpty, ElInput, ElInputNumber, ElOption, ElSelect, ElTag } from "element-plus";
import { IconAlertCircle, IconFolderPlus, IconHistory, IconLayoutDashboard, IconLoader2, IconPhoto, IconPhotoScan, IconPlayerPlay, IconPlus, IconRefresh, IconSparkles, IconVideo, IconX } from "@tabler/icons-vue";
import type { NodeAiModel, NodeMediaModel, NodeMediaResult, NodeMediaPrice, NodeVideoRequest } from "@toonflow/nodes-scaffold/nodeAi";
import type { StudioContext, StudioReference } from "../studioContext";
import modelForm from "./modelForm.vue";
import studioPreview from "./studioPreview.vue";
import { describeStudioError } from "../studioRequests";
import { getMediaMimeType } from "../mediaTypes";
import { pendingPrompt, finishPrompt, type PromptTransfer } from "../promptTransfer";
const props = defineProps<{ kind: "image" | "video"; context: StudioContext }>();
type Job = { id: string; createdAt: number; prompt: string; modelLabel: string; state: "pending" | "running" | "interrupted" | "succeeded" | "failed" | "cancelled"; request: NodeVideoRequest & { size?: string }; results: NodeMediaResult[]; startedAt?: number; finishedAt?: number; error?: string };
const title = computed(() => props.kind === "image" ? "Xưởng tạo ảnh" : "Xưởng tạo video");
const stateLabels = { pending: "Đang chờ", running: "Đang tạo", interrupted: "Chờ kết nối lại", succeeded: "Hoàn thành", failed: "Thất bại", cancelled: "Đã hủy" };
const defaultInstructions = "Viết prompt tạo sản phẩm hoàn chỉnh, chi tiết và nhất quán. Đọc toàn bộ tài liệu phong cách và các tham chiếu trước. Mỗi tác vụ là cuộc trò chuyện độc lập; không được giả định có trí nhớ. Giữ đúng đối tượng, bố cục, tỷ lệ, thời lượng và yêu cầu gốc. Chỉ trả prompt hoàn chỉnh.";
const draft = reactive({ prompt: "", style: "", instructions: defaultInstructions, model: "", textModel: "", ratio: "", size: "", duration: "" as number | "", mode: "text" as NonNullable<NodeVideoRequest["mode"]>, count: 1, queueLimit: 1, selectedJobId: "", promptHistory: [] as { prompt: string; savedAt: number }[], batch: false, references: [] as StudioReference[], other: {} as Record<string, unknown> });
const references = computed(() => [...new Map([...(props.context.references?.() ?? []), ...draft.references].map(item => [item.path, item])).values()]);
const models = shallowRef<NodeMediaModel[]>([]);
const textModels = ref<NodeAiModel[]>([]);
const jobs = ref<Job[]>([]);
const incomingPrompt = ref<PromptTransfer>();
const selected = computed(() => models.value.find(item => modelKey(item) === draft.model));
const modeLabels: Record<string, string> = { text: "Từ văn bản", singleImage: "Ảnh đầu", startEndRequired: "Ảnh đầu và ảnh cuối", endFrameOptional: "Ảnh đầu, ảnh cuối tùy chọn", startFrameOptional: "Ảnh cuối, ảnh đầu tùy chọn" };
const modes = computed(() => (selected.value?.mode?.length ? selected.value.mode : ["text"]).map(value => ({ value, label: Array.isArray(value) ? `Tham chiếu đa phương tiện (${value.map(part => part.replace(/^imageReference:(\d+)$/, "tối đa $1 ảnh").replace(/^videoReference:(\d+)$/, "tối đa $1 video").replace(/^audioReference:(\d+)$/, "tối đa $1 tệp âm thanh")).join(", ")})` : modeLabels[value] || value })));
const durations = computed(() => [...new Set(selected.value?.durationResolutionMap?.flatMap(item => item.duration) ?? [])]);
const compatible = computed(() => selected.value?.durationResolutionMap?.filter(item => !draft.duration || item.duration.includes(Number(draft.duration))) ?? []);
const ratios = computed(() => props.kind === "image" ? selected.value?.imageRatios ?? [] : [...new Set(compatible.value.flatMap(item => item.ratio ?? []))]);
const sizes = computed(() => props.kind === "image" ? selected.value?.imageSizes ?? [] : [...new Set(compatible.value.flatMap(item => item.resolution))]);
const shown = ref(20);
const historyFilter = ref("all");
const filteredJobs = computed(() => [...jobs.value].reverse().filter(job => historyFilter.value === "all" || job.state === historyFilter.value));
const visibleJobs = computed(() => filteredJobs.value.slice(0, shown.value));
const selectedJob = computed(() => jobs.value.find(job => job.id === draft.selectedJobId) ?? jobs.value.at(-1));
const resultIndex = ref(0);
const currentResult = computed(() => selectedJob.value?.results[resultIndex.value] ?? selectedJob.value?.results[0]);
const runningCount = computed(() => jobs.value.filter(job => job.state === "running").length);
const waitingCount = computed(() => jobs.value.filter(job => job.state === "pending").length);
const modelsLoading = ref(false);
const writerVisible = ref(false);
const quoting = ref(false);
const quote = ref<NodeMediaPrice | null>();
let previousPrompt = "";
watch(() => [draft.prompt, draft.model, draft.ratio, draft.size, draft.duration, draft.mode, draft.other, draft.references], () => { quote.value = undefined; }, { deep: true });
function formatDate(value: number) { return new Date(value).toLocaleString("vi-VN"); }
function statusTag(state: Job["state"]): "success" | "danger" | "warning" | "info" { return state === "succeeded" ? "success" : state === "failed" ? "danger" : ["running", "interrupted"].includes(state) ? "warning" : "info"; }
function stashPrompt() { if (previousPrompt.trim() && previousPrompt !== draft.prompt) draft.promptHistory = [{ prompt: previousPrompt, savedAt: Date.now() }, ...draft.promptHistory.filter(item => item.prompt !== previousPrompt)].slice(0, 5); previousPrompt = draft.prompt; }
async function persist() { try { await save(); } catch { /* save reports the error and disables unsafe submissions. */ } }
async function savePrompt() { stashPrompt(); await persist(); }
async function restorePrompt(prompt: string) { draft.prompt = prompt; stashPrompt(); await persist(); }
async function selectJob(job: Job) { draft.selectedJobId = job.id; resultIndex.value = 0; await persist(); }
async function changeQueueLimit() { try { await save(); await props.context.action(`${props.kind}Studio`, "mediaQueueLimit", { limit: draft.queueLimit }); void processQueue(); } catch (cause) { error.value = message(cause); } }
async function removeReference(path: string) { draft.references = draft.references.filter(item => item.path !== path); await persist(); }
async function openLibrary() { try { stashPrompt(); await save(); await props.context.openPromptLibrary?.(); } catch (cause) { error.value = message(cause); } }
async function reuseJob(job: Job) {
  draft.prompt = job.prompt; stashPrompt();
  draft.model = JSON.stringify([job.request.providerId, job.request.modelId]);
  draft.ratio = job.request.ratio ?? ""; draft.size = job.request.resolution ?? job.request.size ?? ""; draft.duration = job.request.duration ?? ""; draft.mode = job.request.mode ?? "text"; draft.other = JSON.parse(JSON.stringify(job.request.other ?? {}));
  draft.references = [...job.request.images ?? [], ...job.request.videos ?? [], ...job.request.firstFrame ? [job.request.firstFrame] : [], ...job.request.lastFrame ? [job.request.lastFrame] : []].map((item, index) => ({ ...item, label: `Tham chiếu ${index + 1}` }));
  await persist();
}
const error = ref("");
const busy = ref(false);
const ready = ref(false);
const fileInput = ref<HTMLInputElement>();
const path = `studioHistory/${props.kind}Studio.json`;
let saveQueue = Promise.resolve();
let processing = false;
let queueTimer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
let snapshot: Awaited<ReturnType<StudioContext["files"]["readTextSnapshot"]>>;
const lifetime = new AbortController();
onScopeDispose(() => { disposed = true; clearTimeout(queueTimer); lifetime.abort(); });
function modelKey(item: { providerId: string; modelId: string; routeId?: string }) { return JSON.stringify([item.providerId, item.routeId ?? item.modelId]); }
function message(cause: unknown) {
  const detail = (cause as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (cause instanceof SyntaxError) return "Tệp cấu hình hoặc lịch sử không phải JSON hợp lệ. Dữ liệu gốc được giữ nguyên.";
  return describeStudioError(cause instanceof Error ? cause.message : undefined);
}
async function save() {
  if (!ready.value) throw new Error("Lịch sử xưởng chưa sẵn sàng. Hãy tải lại trang trước khi lưu.");
  const text = JSON.stringify({ version: 1, draft, jobs: jobs.value });
  const next = saveQueue.catch(() => {}).then(async () => {
    const revision = await props.context.files.writeTextSnapshot(path, text, snapshot);
    snapshot = { ...snapshot, text, revision };
  });
  saveQueue = next;
  try { await next; } catch (cause) { ready.value = false; error.value = `Không lưu được tác vụ: ${message(cause)}. Hãy tải lại trang để lấy dữ liệu mới nhất.`; throw cause; }
}
async function loadModels() {
  modelsLoading.value = true;
  try { const [media, text] = await Promise.all([props.context.ai.getMediaModels(undefined, true), props.context.ai.getModels(undefined, true)]); models.value = media.filter(item => item.type === props.kind); textModels.value = text; }
  catch (cause) { error.value = message(cause); }
  finally { modelsLoading.value = false; }
}
onMounted(async () => {
  try {
    await props.context.files.mkdir("studioHistory").catch((cause: { response?: { data?: { data?: { code?: string } } } }) => { if (cause.response?.data?.data?.code !== "EEXIST") throw cause; });
    const entries = await props.context.files.list("studioHistory");
    if (entries.entries.some(item => item.path === path)) {
      snapshot = await props.context.files.readTextSnapshot(path);
      const saved = JSON.parse(snapshot.text) as { version: number; draft: typeof draft; jobs: Job[] };
      if (saved.version !== 1 || !saved.draft || !Array.isArray(saved.jobs)) throw new Error("Tệp lịch sử xưởng không hợp lệ; dữ liệu gốc được giữ nguyên.");
      Object.assign(draft, saved.draft); jobs.value = saved.jobs;
      if (!Number.isInteger(draft.queueLimit) || draft.queueLimit < 1 || draft.queueLimit > 10 || !Array.isArray(draft.promptHistory) || draft.promptHistory.length > 5 || draft.promptHistory.some(item => typeof item.prompt !== "string" || !Number.isFinite(item.savedAt))) throw new Error("Cài đặt hàng chờ hoặc lịch sử nháp không hợp lệ. Dữ liệu gốc được giữ nguyên.");
    } else {
      await props.context.files.writeJson(path, { version: 1, draft, jobs: [] }, true);
      snapshot = await props.context.files.readTextSnapshot(path);
    }
    previousPrompt = draft.prompt;
    ready.value = true;
    await loadModels();
    try { incomingPrompt.value = pendingPrompt(props.context.directory, props.kind); if (incomingPrompt.value && !draft.prompt.trim()) await applyIncoming(); }
    catch (cause) { error.value = message(cause); }
    const pending = jobs.value.filter(job => ["pending", "running"].includes(job.state));
    if (pending.length) { for (let offset = 0; offset < pending.length; offset += 100) await enqueue(pending.slice(offset, offset + 100)); }
    void processQueue();
  } catch (cause) { error.value = message(cause); }
  finally { if (ready.value) void processQueue(); }
});
async function applyIncoming() {
  const incoming = incomingPrompt.value;
  if (!incoming || !ready.value || busy.value) return;
  try { draft.prompt = incoming.prompt; stashPrompt(); if (incoming.replaceReferences) draft.references = incoming.references; await save(); finishPrompt(incoming); incomingPrompt.value = undefined; }
  catch (cause) { error.value = message(cause); }
}
function skipIncoming() { if (incomingPrompt.value) finishPrompt(incomingPrompt.value); incomingPrompt.value = undefined; }
async function documentPrompt(prompt: string) {
  const texts: string[] = [];
  for (const item of references.value.filter(item => item.mimeType === "text/plain" || /\.txt$/i.test(item.path))) {
    const text = await props.context.files.readText(item.path);
    if (new TextEncoder().encode(text).length > 100000) throw new Error(`Tài liệu ${item.label} vượt quá 100 KB. Hãy rút gọn trước khi gửi.`);
    texts.push(`TÀI LIỆU ${item.label}\n${text}`);
  }
  const media = references.value.filter(item => /^(image|video)\//.test(item.mimeType));
  const mapping = media.map((item, index) => `Tham chiếu ${index + 1}: ${item.label} (${item.mimeType.startsWith("image/") ? "ảnh" : "video"}).`).join("\n");
  return `Đọc toàn bộ tài liệu và tham chiếu bên dưới trước khi thực hiện yêu cầu. Đây là tác vụ độc lập, không có ngữ cảnh từ cuộc trò chuyện trước. Tạo trực tiếp sản phẩm được yêu cầu.\n\nTÀI LIỆU PHONG CÁCH\n${draft.style}\n${props.context.referenceText?.() ?? ""}\n${texts.join("\n\n")}\n\nDANH SÁCH THAM CHIẾU\n${mapping}\n\nYÊU CẦU TẠO\n${prompt}`;
}
async function prepareRequests() {
    const model = selected.value;
    if (!model || !draft.prompt.trim()) throw new Error("Hãy chọn mô hình và nhập prompt.");
    if (!Number.isInteger(draft.count) || draft.count < 1 || draft.count > 100) throw new Error("Số tác vụ phải nằm trong khoảng 1–100.");
    if (draft.ratio && !ratios.value.includes(draft.ratio)) throw new Error("Tỷ lệ đã chọn không được mô hình hỗ trợ. Hãy chọn lại.");
    if (draft.size && !sizes.value.includes(draft.size)) throw new Error("Kích thước đã chọn không tương thích với mô hình và thời lượng.");
    if (draft.duration && !durations.value.includes(Number(draft.duration))) throw new Error("Thời lượng đã chọn không được mô hình hỗ trợ.");
    if (props.kind === "video" && model.durationResolutionMap?.length && !model.durationResolutionMap.some(item => (!draft.duration || item.duration.includes(Number(draft.duration))) && (!draft.size || item.resolution.includes(draft.size)) && (!draft.ratio || !item.ratio?.length || item.ratio.includes(draft.ratio)))) throw new Error("Tổ hợp thời lượng, độ phân giải và tỷ lệ không được mô hình hỗ trợ. Hãy chọn lại thông số.");
    const imageRefs = references.value.filter(item => item.mimeType.startsWith("image/")).map(({ path, mimeType }) => ({ path, mimeType }));
    const videoRefs = references.value.filter(item => item.mimeType.startsWith("video/")).map(({ path, mimeType }) => ({ path, mimeType }));
    if (props.kind === "image" && videoRefs.length) throw new Error("Mô hình tạo ảnh chỉ nhận ảnh và tài liệu văn bản tham chiếu.");
    const input = draft.batch ? draft.prompt.split(/\r?\n/).map(item => item.trim()).filter(Boolean) : [draft.prompt.trim()];
    if (input.length * draft.count > 100) throw new Error("Mỗi lần chỉ được thêm tối đa 100 tác vụ.");
    const requests: Job[] = [];
    const contextPrompt = await documentPrompt("");
    for (const prompt of input) for (let index = 0; index < draft.count; index++) {
      const request: Job["request"] = { directory: props.context.directory, providerId: model.providerId, modelId: model.routeId ?? model.modelId, prompt: contextPrompt + prompt, outputDirectory: `assets/${props.kind}Studio`, other: JSON.parse(JSON.stringify(draft.other)) };
      if (draft.ratio) request.ratio = draft.ratio;
      if (draft.size) { if (props.kind === "image") request.size = draft.size; else request.resolution = draft.size; }
      if (props.kind === "video" && draft.duration) request.duration = Number(draft.duration);
      if (props.kind === "video" && !modes.value.some(item => JSON.stringify(item.value) === JSON.stringify(draft.mode))) throw new Error("Hãy chọn chế độ được mô hình video hỗ trợ.");
      if (props.kind === "video") request.mode = draft.mode;
      if (props.kind === "video" && typeof draft.mode === "string" && draft.mode !== "text") {
        if (!imageRefs.length || (draft.mode === "startEndRequired" && imageRefs.length !== 2) || imageRefs.length > 2) throw new Error("Chế độ khung hình cần đúng số ảnh đầu/cuối đã chọn.");
        request.mode = draft.mode;
        if (draft.mode === "startFrameOptional" && imageRefs.length === 1) request.lastFrame = imageRefs[0];
        else { request.firstFrame = imageRefs[0]; if (imageRefs[1]) request.lastFrame = imageRefs[1]; }
      } else { if (imageRefs.length) request.images = imageRefs; if (videoRefs.length) request.videos = videoRefs; }
      if (props.kind === "video") {
        if (videoRefs.length) request.videos = videoRefs;
        request.referenceOrder = references.value.filter(item => /^(image|video)\//.test(item.mimeType)).map(item => {
          if (request.firstFrame?.path === item.path) return { type: "firstFrame" as const };
          if (request.lastFrame?.path === item.path) return { type: "lastFrame" as const };
          return item.mimeType.startsWith("image/") ? { type: "image" as const, index: imageRefs.findIndex(ref => ref.path === item.path) } : { type: "video" as const, index: videoRefs.findIndex(ref => ref.path === item.path) };
        });
      }
      requests.push({ id: crypto.randomUUID(), createdAt: Date.now(), prompt, modelLabel: `${model.providerLabel} · ${model.label}`, state: "pending", request, results: [] });
    }
    return requests;
}
async function submit() {
  if (busy.value || !ready.value) return;
  busy.value = true; error.value = "";
  try {
    stashPrompt();
    const requests = await prepareRequests();
    jobs.value.push(...requests); draft.selectedJobId = requests[0]?.id ?? draft.selectedJobId; resultIndex.value = 0;
    await save(); await enqueue(requests); void processQueue();
  } catch (cause) { error.value = message(cause); }
  finally { busy.value = false; if (ready.value) void processQueue(); }
}
async function estimate() {
  if (busy.value || !ready.value) return;
  quoting.value = true; busy.value = true; error.value = "";
  try { const request = (await prepareRequests())[0]?.request; if (request) { const value = await props.context.ai.getMediaPrice({ ...request, mediaType: props.kind } as Parameters<StudioContext["ai"]["getMediaPrice"]>[0], lifetime.signal); quote.value = value ? { ...value, tips: [value.tips, "Ước tính cho tác vụ đầu tiên; tác vụ khác được tính riêng."].filter(Boolean).join(" ") } : null; } }
  catch (cause) { error.value = message(cause); }
  finally { quoting.value = false; busy.value = false; }
}
type QueueStatus = { taskId: string; state: string; createdAt?: number; result?: { code: number; message?: string; data?: NodeMediaResult[] } };
async function enqueue(items: Job[], resume = false) {
  await props.context.action(`${props.kind}Studio`, "mediaQueueLimit", { limit: draft.queueLimit });
  await props.context.action(`${props.kind}Studio`, "enqueueMedia", { jobs: items.map(job => ({ id: job.id, request: job.request })), resume });
}
async function processQueue() {
  if (processing || disposed || !ready.value) return;
  clearTimeout(queueTimer); processing = true;
  try {
    const pending = jobs.value.filter(job => ["pending", "running", "interrupted"].includes(job.state));
    let changed = false;
    for (let offset = 0; offset < pending.length; offset += 100) {
      const statuses = await props.context.action(`${props.kind}Studio`, "mediaQueueStatus", { ids: pending.slice(offset, offset + 100).map(job => job.id) }) as QueueStatus[];
      if (disposed) return;
      for (const status of statuses) {
        const job = jobs.value.find(job => job.id === status.taskId);
        if (!job) continue;
        const state: Job["state"] = status.state === "queued" ? "pending" : stateLabels[status.state as Job["state"]] ? status.state as Job["state"] : "interrupted";
        if (job.state !== state) { job.state = state; if (["succeeded", "failed", "cancelled"].includes(state)) job.finishedAt = Date.now(); changed = true; }
        if (state === "running" && !job.startedAt) { job.startedAt = status.createdAt || Date.now(); changed = true; }
        if (state === "succeeded" && !job.results.length && status.result?.code === 200 && status.result.data?.length) {
          job.results = status.result.data; job.finishedAt = Date.now(); changed = true;
          try { await props.context.onResult?.(job.results); } catch (cause) { job.error = `Đã tạo sản phẩm, nhưng chưa đồng bộ được Canvas: ${message(cause)}`; }
        }
        const detail = status.result && status.result.code !== 200 ? status.result.message : undefined;
        if (detail && job.error !== detail) { job.error = describeStudioError(detail, status.result?.code); changed = true; }
      }
    }
    if (changed) await save();
  } catch (cause) { if (!disposed) error.value = message(cause); }
  finally { processing = false; if (!disposed && ready.value && jobs.value.some(job => ["pending", "running"].includes(job.state))) queueTimer = setTimeout(processQueue, 2000); }
}
async function cancel(job: Job) { try { await props.context.action(`${props.kind}Studio`, "cancelQueuedMedia", { id: job.id }); await processQueue(); } catch (cause) { error.value = message(cause); } }
async function recover(job: Job) { try { await enqueue([job], true); job.state = "pending"; job.error = undefined; await save(); void processQueue(); } catch (cause) { error.value = message(cause); } }
async function retry(job: Job) { try { const next: Job = { ...JSON.parse(JSON.stringify(job)), id: crypto.randomUUID(), createdAt: Date.now(), startedAt: undefined, finishedAt: undefined, state: "pending", results: [], error: undefined }; jobs.value.push(next); draft.selectedJobId = next.id; await save(); await enqueue([next]); void processQueue(); } catch (cause) { error.value = message(cause); } }
async function addFiles(files: File[]) { try { for (const file of files) { if (!/^(image|video)\//.test(getMediaMimeType(file)) && !/\.txt$/i.test(file.name)) throw new Error("Chỉ nhận ảnh, video và tệp .txt."); if (/\.txt$/i.test(file.name) && file.size > 100000) throw new Error("Tài liệu văn bản tham chiếu tối đa 100 KB."); const reference = await props.context.upload(file); if (!draft.references.some(item => item.path === reference.path)) draft.references.push(reference); } await save(); } catch (cause) { error.value = message(cause); } }
async function chooseFiles(event: Event) { const input = event.target as HTMLInputElement; await addFiles([...input.files ?? []]); input.value = ""; }
async function dropFiles(event: DragEvent) { await addFiles([...event.dataTransfer?.files ?? []]); }
async function pickAssets() { try { draft.references.push(...await props.context.pickAssets("image/*,video/*,text/plain")); await save(); } catch (cause) { error.value = message(cause); } }
async function rewrite() {
  const model = textModels.value.find(item => modelKey(item) === draft.textModel);
  if (!model) { error.value = "Hãy chọn mô hình viết prompt trong cài đặt từng bước."; return; }
  busy.value = true;
  try { const result = await props.context.ai.generate({ providerId: model.providerId, modelId: model.routeId ?? model.modelId, directory: props.context.directory, systemPrompt: draft.instructions, prompt: await documentPrompt(draft.prompt), references: references.value.filter(item => /^(image|video)\//.test(item.mimeType)).map(item => ({ dataType: item.mimeType.startsWith("image/") ? "IMAGE" as const : "VIDEO" as const, value: { url: item.path, mimeType: item.mimeType } })), signal: lifetime.signal }); draft.prompt = result.text; stashPrompt(); await save(); writerVisible.value = false; }
  catch (cause) { error.value = message(cause); } finally { busy.value = false; }
}
async function sendToCanvas(results: NodeMediaResult[]) { try { await props.context.sendCanvas(results); } catch (cause) { error.value = message(cause); } }
async function useReference(result: NodeMediaResult) { if (!draft.references.some(item => item.path === result.path)) draft.references.push({ ...result, label: result.path.split("/").at(-1) ?? "Ảnh tham chiếu" }); await persist(); }
</script>
<style scoped lang="scss">
.mediaStudio {
  container-type: inline-size; min-height: 0; padding: 8px clamp(8px,2vw,24px) 28px; color: var(--el-text-color-primary); font-family: inherit;
  .studioHeader { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 26px; h1 { margin: 5px 0 7px; font-size: clamp(24px,3vw,32px); font-weight: 700; } p { margin: 0; color: var(--el-text-color-secondary); font-size: 14px; } }
  .studioHeaderActions,.referenceActions,.resultActions { display: flex; flex-wrap: wrap; gap: 8px; :deep(.el-button) { margin-left: 0; } }
  .studioColumns { display: grid; grid-template-columns: minmax(300px,440px) minmax(0,1fr); align-items: start; gap: 22px; margin-top: 20px; }
  .studioComposer,.studioResults { min-width: 0; } :deep(.el-card) { border-radius: 16px; } :deep(.el-card__header) { padding: 19px 22px; } :deep(.el-card__body) { padding: 22px; }
  .studioCardHeading { display: flex; justify-content: space-between; align-items: center; gap: 8px; > span { display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 650; } > .el-select { max-width: 150px; } }
  .fieldLabel { display: grid; gap: 8px; margin: 22px 0 8px; font-size: 13px; font-weight: 650; > span { color: var(--el-color-danger); } .el-select,.el-input-number { width: 100%; } }
  .promptHeading { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 8px; .fieldLabel { margin: 0; display: block; } }
  .fieldHint { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.6; }
  .studioAdvanced,.promptTransfer { margin: 12px 0; padding: 9px 12px; border: 1px solid var(--el-border-color-light); border-radius: 8px; summary { cursor: pointer; font-size: 13px; } }
  .incomingText,.jobPrompt { white-space: pre-wrap; overflow-wrap: anywhere; } .incomingText { max-height: 180px; overflow: auto; } .draftVersion { display: grid; gap: 6px; margin-top: 8px; }
  .studioOptions { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 0 13px; }
  .referenceHeading { display: flex; justify-content: space-between; align-items: end; margin-bottom: 10px; color: var(--el-text-color-secondary); font-size: 12px; }
  .referenceArea { display: flex; flex-wrap: wrap; gap: 10px; align-items: start; .referenceItem { position: relative; width: 94px; small { display: block; max-width: 94px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 4px; } > .el-button { position: absolute; top: 3px; right: 3px; } } .referenceAdd { display: grid; place-content: center; gap: 7px; justify-items: center; color: var(--el-text-color-secondary); border: 1px dashed var(--el-border-color); background: var(--el-fill-color-light); border-radius: 10px; width: 94px; height: 94px; cursor: pointer; font: inherit; font-size: 11px; } }
  .referenceActions { margin-top: 10px; } .studioSubmit { display: grid; margin: 16px 0 14px; } .studioEstimate { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 14px; font-size: 12px; small { width: 100%; } }
  .studioResults { display: grid; gap: 22px; } .resultCard { display: grid; gap: 15px; } .resultMeta { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 12px; color: var(--el-text-color-secondary); }
  .resultPlaceholder { display: grid; place-content: center; justify-items: center; gap: 12px; min-height: 280px; border-radius: 12px; background: var(--el-fill-color-light); color: var(--el-text-color-secondary); }
  .resultChoices { display: flex; flex-wrap: wrap; gap: 6px; } .studioError { color: var(--el-color-danger); white-space: pre-wrap; }
  .taskList { display: grid; max-height: 600px; overflow: auto; } .taskRow { display: flex; gap: 12px; align-items: center; padding: 14px 10px; width: 100%; text-align: start; cursor: pointer; border: 0; border-bottom: 1px solid var(--el-border-color-light); border-radius: 8px; background: transparent; color: inherit; font: inherit; &.selected { background: var(--el-color-primary-light-9); } .taskDescription { flex: 1; min-width: 0; display: grid; gap: 5px; strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; } small { color: var(--el-text-color-secondary); font-size: 11px; } } .taskIcon { color: var(--el-text-color-secondary); } }
  .spinning { animation: studioSpin 1.2s linear infinite; }
}
@container (max-width: 800px) { .mediaStudio .studioColumns { grid-template-columns: minmax(0,1fr); } .mediaStudio .studioHeader { flex-wrap: wrap; } }
@keyframes studioSpin { to { transform: rotate(360deg); } }
</style>
