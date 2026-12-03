<template>
  <section class="mediaStudio" :class="{ embeddedStudio: embedded }" :aria-label="title">
    <header class="studioHeader">
      <div class="studioTitle"><span class="studioMark"><icon-photo v-if="kind === 'image'" :size="22" /><icon-video v-else :size="22" /></span><div><h1>{{ title }}</h1><p>{{ runningCount }} đang tạo · {{ waitingCount }} đang chờ</p></div></div>
      <div class="headerActions"><el-button :icon="IconHistory" @click="historyVisible = true">Lịch sử · {{ jobs.length }}</el-button><el-button :icon="IconSettings" :aria-pressed="settingsVisible" @click="settingsVisible = !settingsVisible">Thông số</el-button><el-button :icon="IconRefresh" :loading="modelsLoading" aria-label="Làm mới mô hình và trạng thái tác vụ" @click="refresh">Làm mới</el-button></div>
    </header>
    <el-alert v-if="error" class="studioNotice" :title="error" type="error" showIcon closable @close="error = ''" />
    <div class="studioBody" :class="{ settingsClosed: !settingsVisible }">
      <aside v-if="settingsVisible" class="studioSettings" aria-label="Mô hình và thông số tạo">
        <section class="settingsSection"><div class="sectionHeading"><h2>Mô hình AI</h2><el-button v-if="context.openSettings" text size="small" aria-label="Mở cài đặt mô hình AI" @click="context.openSettings('mediaModel')"><icon-settings :size="16" /></el-button></div>
          <label class="fieldLabel">Mô hình {{ kind === 'image' ? 'ảnh' : 'video' }}<el-select v-model="draft.model" filterable :disabled="busy" placeholder="Chọn mô hình" @change="persist"><el-option v-for="item in models" :key="modelKey(item)" :label="`${item.providerLabel} · ${item.label}`" :value="modelKey(item)" /></el-select></label>
          <p v-if="selected" class="fieldHint">{{ selected.providerLabel }} · {{ selected.label }}</p>
          <el-alert v-else-if="!modelsLoading" title="Chọn mô hình để bắt đầu" type="info" :closable="false" />
        </section>
        <section class="settingsSection"><h2>Thông số đầu ra</h2><div class="studioOptions">
          <label class="fieldLabel">Tỷ lệ<el-select v-model="draft.ratio" :disabled="busy" @change="persist"><el-option label="Mặc định" value="" /><el-option v-for="item in ratios" :key="item" :label="item" :value="item" /></el-select></label>
          <label class="fieldLabel">Độ phân giải<el-select v-model="draft.size" :disabled="busy" @change="persist"><el-option label="Mặc định" value="" /><el-option v-for="item in sizes" :key="item" :label="item === 'auto' ? 'Tự động' : item" :value="item" /></el-select></label>
          <label v-if="kind === 'video'" class="fieldLabel">Thời lượng<el-select v-model="draft.duration" :disabled="busy" @change="persist"><el-option label="Mặc định" value="" /><el-option v-for="item in durations" :key="item" :label="`${item} giây`" :value="item" /></el-select></label>
        </div>
          <label v-if="kind === 'video'" class="fieldLabel">Chế độ tham chiếu<el-select :modelValue="JSON.stringify(draft.mode)" :disabled="busy" @update:modelValue="value => { draft.mode = JSON.parse(value); }" @change="persist"><el-option v-for="item in modes" :key="JSON.stringify(item.value)" :value="JSON.stringify(item.value)" :label="item.label" /></el-select></label>
          <modelForm v-model="draft.other" :rules="selected?.rules" :disabled="busy" @update:modelValue="persist" />
        </section>
        <details class="settingsSection"><summary>Tạo hàng loạt và hàng chờ</summary><div class="studioOptions"><label class="fieldLabel">Số tác vụ<el-input-number v-model="draft.count" :min="1" :max="100" :disabled="busy" @change="persist" /></label><label class="fieldLabel">Chạy cùng lúc<el-select v-model="draft.queueLimit" :disabled="busy" @change="changeQueueLimit"><el-option v-for="limit in 10" :key="limit" :value="limit" :label="String(limit)" /></el-select></label></div><el-checkbox v-model="draft.batch" :disabled="busy" @change="persist">Mỗi dòng prompt là một tác vụ</el-checkbox></details>
        <details class="settingsSection"><summary>Phong cách và ngữ cảnh</summary><label class="fieldLabel">Tài liệu phong cách<el-input v-model="draft.style" type="textarea" :rows="5" :disabled="busy" @change="persist" /></label><p class="fieldHint">Phong cách, nội dung .txt và tài liệu được gửi lại trong mỗi tác vụ độc lập.</p></details>
        <details v-if="draft.promptHistory.length" class="settingsSection"><summary>Lịch sử nháp ({{ draft.promptHistory.length }}/5)</summary><div v-for="version in draft.promptHistory" :key="version.savedAt" class="draftVersion"><details><summary>{{ formatDate(version.savedAt) }}</summary><p class="incomingText">{{ version.prompt }}</p></details><el-button size="small" :disabled="busy" @click="restorePrompt(version.prompt)">Dùng bản này</el-button></div></details>
      </aside>
      <div class="studioWorkspace">
        <section class="studioStage" aria-label="Kết quả tạo">
          <template v-if="selectedJob">
            <div class="stageHeader"><div class="resultHeading"><el-tag :type="statusTag(selectedJob.state)" size="small">{{ stateLabels[selectedJob.state] }}</el-tag><span>{{ selectedJob.modelLabel }}</span></div><time>{{ formatDate(selectedJob.createdAt) }}</time></div>
            <div class="stageMedia"><studioPreview v-if="currentResult" :key="currentResult.path" :context="context" :media="currentResult" :label="selectedJob.prompt" large /><div v-else class="resultPlaceholder"><icon-loader-2 v-if="['pending','running'].includes(selectedJob.state)" :size="36" class="spinning" /><icon-alert-circle v-else-if="selectedJob.error" :size="36" /><icon-sparkles v-else :size="36" /><h2>{{ stateLabels[selectedJob.state] }}</h2><p>{{ selectedJob.error || (selectedJob.state === 'pending' ? 'Yêu cầu đã được lưu vào hàng chờ của xưởng.' : selectedJob.state === 'running' ? 'Bạn có thể tiếp tục soạn prompt khác trong khi chờ kết quả.' : 'Prompt và thông số đã được lưu trong dự án.') }}</p></div></div>
            <div class="stageDetails"><div v-if="selectedJob.results.length > 1" class="resultActions"><el-button v-for="(result, index) in selectedJob.results" :key="result.path" size="small" :type="result.path === currentResult?.path ? 'primary' : 'default'" @click="resultIndex = index">Kết quả {{ index + 1 }}</el-button></div><details><summary class="jobSummary">{{ selectedJob.prompt }}</summary><p class="jobPrompt">{{ selectedJob.request.prompt }}</p><p>Mã tác vụ: <code>{{ selectedJob.id }}</code></p><p v-if="selectedJob.finishedAt">Thời gian xử lý: {{ Math.max(0, Math.round((selectedJob.finishedAt - (selectedJob.startedAt || selectedJob.createdAt)) / 1000)) }} giây</p></details><small>{{ selectedJob.request.ratio || 'Tỷ lệ mặc định' }} · {{ selectedJob.request.resolution || selectedJob.request.size || 'Độ phân giải mặc định' }}{{ selectedJob.request.duration ? ` · ${selectedJob.request.duration} giây` : '' }}</small><p v-if="currentResult && selectedJob.error" class="studioError" role="alert">{{ selectedJob.error }}</p>
              <div class="resultActions"><el-button v-if="currentResult" size="small" :icon="IconFolderPlus" @click="context.saveAsset(currentResult)">Lưu vào kho</el-button><el-button v-if="currentResult" size="small" :icon="IconLayoutDashboard" @click="sendToCanvas([currentResult])">Đưa vào Canvas</el-button><el-button size="small" @click="reuseJob(selectedJob)">Dùng lại prompt và thông số</el-button><el-button v-if="['notSubmitted','pending','running','interrupted'].includes(selectedJob.state)" size="small" type="danger" plain :disabled="busy" @click="cancel(selectedJob)">Hủy</el-button><el-button v-if="['notSubmitted','interrupted'].includes(selectedJob.state)" size="small" type="primary" :disabled="busy" @click="recover(selectedJob)">{{ selectedJob.state === 'notSubmitted' ? 'Gửi yêu cầu đã lưu' : 'Kiểm tra lại' }}</el-button><el-button v-if="['failed','cancelled'].includes(selectedJob.state)" size="small" :disabled="busy" @click="retry(selectedJob)">Tạo lại</el-button></div>
            </div>
          </template>
          <div v-else class="resultPlaceholder emptyStage"><span class="emptyMark"><icon-photo v-if="kind === 'image'" :size="36" /><icon-video v-else :size="36" /></span><h2>Bắt đầu từ ý tưởng của bạn</h2><p>Chọn mô hình, thêm tài liệu tham chiếu rồi nhập prompt ở bên dưới.</p></div>
        </section>
        <form class="studioComposer" aria-label="Soạn prompt và tạo nội dung" @submit.prevent="submit" @dragover.prevent @drop="dropFiles">
          <div v-if="incomingPrompt" class="promptTransfer"><strong>{{ incomingPrompt.title || 'Prompt từ thư viện' }}</strong><details><summary>Xem mẫu mới</summary><p class="incomingText">{{ incomingPrompt.prompt }}</p></details><div class="resultActions"><el-button size="small" type="primary" :disabled="busy || !ready" @click="applyIncoming">Áp dụng mẫu</el-button><el-button size="small" @click="skipIncoming">Giữ nháp hiện tại</el-button></div></div>
          <div class="composerToolbar"><div class="referenceActions"><el-button size="small" :icon="IconPaperclip" :disabled="busy || !ready" @click="referencesVisible = !referencesVisible">Tham chiếu{{ references.length ? ` · ${references.length}` : '' }}</el-button><el-button size="small" :icon="IconSparkles" :disabled="busy || !draft.prompt.trim()" @click="writerVisible = true">Viết prompt</el-button><el-button v-if="context.openPromptLibrary" size="small" :disabled="busy" @click="openLibrary">Thư viện prompt</el-button></div><span class="fieldHint">{{ selected?.label || 'Chưa chọn mô hình' }}</span></div>
          <div v-if="referencesVisible" class="referencePanel"><div class="referenceArea"><div v-for="(item, index) in references" :key="item.path" class="referenceItem"><studioPreview :context="context" :media="item" :label="item.label" compact /><small :title="item.label">{{ index + 1 }}. {{ item.label }}</small><el-button v-if="draft.references.some(ref => ref.path === item.path)" circle size="small" :icon="IconX" :disabled="busy" :aria-label="`Bỏ ${item.label}`" @click="removeReference(item.path)" /><small v-else>Từ Canvas</small></div><button type="button" class="referenceAdd" :disabled="busy || !ready" @click="fileInput?.click()"><icon-plus :size="20" /><span>Tải tệp lên</span></button></div><div class="referenceActions"><el-button size="small" :disabled="busy || !ready" @click="pickAssets">Chọn từ kho</el-button><el-button v-if="kind === 'image' && currentResult" size="small" :disabled="busy" @click="useReference(currentResult)">Dùng ảnh kết quả</el-button><small>Kéo thả ảnh, video hoặc .txt vào khung soạn.</small></div></div>
          <input ref="fileInput" hidden type="file" multiple accept="image/*,video/*,.txt,text/plain" @change="chooseFiles" />
          <label class="promptLabel" :for="`studioPrompt${kind}`">Mô tả ý tưởng</label><el-input :id="`studioPrompt${kind}`" v-model="draft.prompt" type="textarea" :rows="3" :maxlength="100000" showWordLimit resize="none" :disabled="busy || !ready" :placeholder="kind === 'image' ? 'Mô tả nhân vật, bối cảnh, ánh sáng và phong cách ảnh…' : 'Mô tả cảnh quay, chuyển động và hành động trong video…'" @change="savePrompt" />
          <footer class="composerFooter"><div class="studioEstimate"><el-button text size="small" :loading="quoting" :disabled="busy || !selected || !draft.prompt.trim()" @click="estimate">Ước tính chi phí</el-button><span>{{ quote?.price || 'Theo nhà cung cấp' }}</span><small v-if="quote?.tips">{{ quote.tips }}</small></div><el-button class="createButton" type="primary" nativeType="submit" :icon="IconSparkles" :loading="busy && !quoting" :disabled="busy || !ready || !selected || !draft.prompt.trim()">{{ busy && !quoting ? 'Đang gửi…' : kind === 'image' ? 'Tạo ảnh' : 'Tạo video' }}</el-button></footer>
        </form>
      </div>
    </div>
    <el-dialog v-model="historyVisible" title="Lịch sử tác vụ" width="min(800px,95vw)" appendToBody><div class="historyToolbar"><el-select v-model="historyFilter" size="small" aria-label="Lọc lịch sử"><el-option label="Tất cả tác vụ" value="all" /><el-option v-for="(label, state) in stateLabels" :key="state" :label="label" :value="state" /></el-select><span>{{ filteredJobs.length }} tác vụ</span></div><div class="taskList"><button v-for="job in visibleJobs" :key="job.id" type="button" class="taskRow" :class="{ selected: selectedJob?.id === job.id }" @click="selectJob(job); historyVisible = false"><span class="taskIcon"><icon-photo v-if="kind === 'image'" :size="20" /><icon-video v-else :size="20" /></span><span class="taskDescription"><strong>{{ job.prompt }}</strong><small>{{ job.modelLabel }}</small><small>{{ formatDate(job.createdAt) }}</small></span><el-tag :type="statusTag(job.state)" size="small">{{ stateLabels[job.state] }}</el-tag></button></div><el-empty v-if="!visibleJobs.length" description="Chưa có tác vụ phù hợp" :imageSize="84" /><el-button v-if="filteredJobs.length > shown" text @click="shown += 20">Xem thêm</el-button></el-dialog>
    <el-dialog v-model="writerVisible" title="Viết prompt" width="min(680px,95vw)" appendToBody><label class="fieldLabel">Mô hình văn bản<el-select v-model="draft.textModel" :disabled="busy" @change="persist"><el-option v-for="item in textModels" :key="modelKey(item)" :label="`${item.providerLabel} · ${item.label}`" :value="modelKey(item)" /></el-select></label><label class="fieldLabel">Yêu cầu viết lại prompt<el-input v-model="draft.instructions" type="textarea" :rows="6" :disabled="busy" @change="persist" /></label><p class="fieldHint">Ý tưởng gốc, phong cách, nội dung .txt và ảnh tham chiếu được gửi đầy đủ cho lần viết này.</p><template #footer><el-button @click="writerVisible = false">Đóng</el-button><el-button type="primary" :loading="busy" :disabled="!draft.textModel || !draft.prompt.trim()" @click="rewrite">Viết lại prompt</el-button></template></el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onScopeDispose, reactive, ref, shallowRef, watch } from "vue";
import { ElAlert, ElButton, ElCheckbox, ElDialog, ElEmpty, ElInput, ElInputNumber, ElOption, ElSelect, ElTag } from "element-plus";
import { IconAlertCircle, IconFolderPlus, IconHistory, IconLayoutDashboard, IconLoader2, IconPaperclip, IconPhoto, IconPlus, IconRefresh, IconSettings, IconSparkles, IconVideo, IconX } from "@tabler/icons-vue";
import type { NodeAiModel, NodeMediaModel, NodeMediaResult, NodeMediaPrice, NodeVideoRequest } from "@toonflow/nodes-scaffold/nodeAi";
import type { StudioContext, StudioReference } from "../studioContext";
import modelForm from "./modelForm.vue";
import studioPreview from "./studioPreview.vue";
import { describeStudioError } from "../studioRequests";
import { getMediaMimeType } from "../mediaTypes";
import { pendingPrompt, finishPrompt, type PromptTransfer } from "../promptTransfer";
import { getVideoRatios } from "@toonflow/providers";
const props = defineProps<{ kind: "image" | "video"; context: StudioContext; embedded?: boolean }>();
type Job = { id: string; createdAt: number; prompt: string; modelLabel: string; state: "notSubmitted" | "pending" | "running" | "interrupted" | "succeeded" | "failed" | "cancelled"; request: NodeVideoRequest & { size?: string }; results: NodeMediaResult[]; startedAt?: number; finishedAt?: number; error?: string };
const title = computed(() => props.kind === "image" ? "Xưởng tạo ảnh" : "Xưởng tạo video");
const stateLabels = { notSubmitted: "Chưa gửi tới AI", pending: "Đang chờ", running: "Đang tạo", interrupted: "Cần xác minh tác vụ", succeeded: "Hoàn thành", failed: "Thất bại", cancelled: "Đã hủy" };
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
const ratios = computed(() => props.kind === "image" ? selected.value?.imageRatios ?? [] : getVideoRatios(selected.value?.durationResolutionMap, draft.duration || undefined, draft.size || undefined));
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
const historyVisible = ref(false);
const settingsVisible = ref(true);
const referencesVisible = ref(false);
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
let processing: Promise<void> | undefined;
let queueTimer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
let snapshot: Awaited<ReturnType<StudioContext["files"]["readTextSnapshot"]>>;
const lifetime = new AbortController();
onScopeDispose(() => { disposed = true; clearTimeout(queueTimer); lifetime.abort(); });
function modelKey(item: { providerId: string; modelId: string; routeId?: string }) { return JSON.stringify([item.providerId, item.routeId ?? item.modelId]); }
function message(cause: unknown) {
  const response = (cause as { response?: { data?: { message?: unknown; data?: unknown } } } | null)?.response?.data;
  const detail = response?.message;
  if (typeof detail === "string" && detail.trim()) {
    const issues = Array.isArray(response?.data) ? response.data.slice(0, 8).flatMap(item => typeof item === "string" ? [item] : item && typeof item.message === "string" ? [`${Array.isArray(item.path) ? item.path.join(".") + ": " : ""}${item.message}`] : []) : [];
    return describeStudioError([detail, ...issues].join("\n"), (cause as { response?: { status?: number } }).response?.status);
  }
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
async function refresh() { error.value = ""; await loadModels(); await processQueue(); }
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
    referencesVisible.value = references.value.length > 0;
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
    if (props.kind === "video") {
      if (draft.mode === "text" && imageRefs.length + videoRefs.length) throw new Error("Chế độ Từ văn bản không nhận ảnh hoặc video. Hãy chọn chế độ tham chiếu được mô hình hỗ trợ hoặc bỏ tài liệu media.");
      if (draft.mode === "singleImage" && (imageRefs.length !== 1 || videoRefs.length)) throw new Error("Chế độ Một ảnh tham chiếu cần đúng 1 ảnh và không nhận video.");
      if (Array.isArray(draft.mode)) {
        const limit = (type: string) => Number((draft.mode as string[]).find(value => value.startsWith(`${type}Reference:`))?.split(":")[1] ?? 0);
        if (!imageRefs.length && !videoRefs.length) throw new Error("Chế độ tham chiếu hỗn hợp cần ít nhất một ảnh hoặc video.");
        if (imageRefs.length > limit("image") || videoRefs.length > limit("video")) throw new Error(`Chế độ đã chọn nhận tối đa ${limit("image")} ảnh và ${limit("video")} video. Hãy điều chỉnh tài liệu tham chiếu.`);
      }
    }
    const input = draft.batch ? draft.prompt.split(/\r?\n/).map(item => item.trim()).filter(Boolean) : [draft.prompt.trim()];
    if (input.length * draft.count > 100) throw new Error("Mỗi lần chỉ được thêm tối đa 100 tác vụ.");
    const requests: Job[] = [];
    const contextPrompt = await documentPrompt("");
    for (const prompt of input) for (let index = 0; index < draft.count; index++) {
      if ((contextPrompt + prompt).length > 100000) throw new Error("Tổng prompt, phong cách và tài liệu ngữ cảnh vượt quá 100.000 ký tự. Hãy rút gọn tài liệu trước khi tạo.");
      const request: Job["request"] = { directory: props.context.directory, providerId: model.providerId, modelId: model.routeId ?? model.modelId, prompt: contextPrompt + prompt, outputDirectory: `assets/${props.kind}Studio`, other: JSON.parse(JSON.stringify(draft.other)) };
      if (draft.ratio) request.ratio = draft.ratio;
      if (draft.size) { if (props.kind === "image") request.size = draft.size; else request.resolution = draft.size; }
      if (props.kind === "video" && draft.duration) request.duration = Number(draft.duration);
      if (props.kind === "video" && !modes.value.some(item => JSON.stringify(item.value) === JSON.stringify(draft.mode))) throw new Error("Hãy chọn chế độ được mô hình video hỗ trợ.");
      if (props.kind === "video") request.mode = draft.mode;
      if (props.kind === "video" && ["startEndRequired", "endFrameOptional", "startFrameOptional"].includes(String(draft.mode))) {
        if (videoRefs.length) throw new Error("Chế độ ảnh đầu/cuối không nhận video tham chiếu. Hãy chọn chế độ tham chiếu hỗn hợp nếu mô hình hỗ trợ.");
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
      requests.push({ id: crypto.randomUUID(), createdAt: Date.now(), prompt, modelLabel: `${model.providerLabel} · ${model.label}`, state: "notSubmitted", request, results: [] });
    }
    return requests;
}
async function submit() {
  if (busy.value || !ready.value) return;
  busy.value = true; error.value = "";
  try {
    stashPrompt();
    const requests = await prepareRequests();
    await props.context.action(`${props.kind}Studio`, "validateMedia", { jobs: requests.map(job => ({ id: job.id, request: job.request })) });
    jobs.value.push(...requests); draft.selectedJobId = requests[0]?.id ?? draft.selectedJobId; resultIndex.value = 0;
    await save(); await enqueue(requests); await save(); void processQueue();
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
  for (const job of items) { if (["notSubmitted", "interrupted"].includes(job.state)) { job.state = "pending"; job.error = undefined; } }
}
function processQueue(): Promise<void> {
  if (processing) return processing;
  if (disposed || !ready.value) return Promise.resolve();
  clearTimeout(queueTimer);
  processing = Promise.resolve().then(async () => {
    try {
      const pending = jobs.value.filter(job => ["notSubmitted", "pending", "running", "interrupted"].includes(job.state));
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
          const nextError = detail ? (state === "notSubmitted" ? detail : describeStudioError(detail, status.result?.code)) : undefined;
          if (job.error !== nextError && (!job.results.length || detail)) { job.error = nextError; changed = true; }
        }
      }
      if (changed) await save();
    } catch (cause) { if (!disposed) error.value = message(cause); }
    finally { processing = undefined; if (!disposed && ready.value && jobs.value.some(job => ["pending", "running"].includes(job.state))) queueTimer = setTimeout(processQueue, 2000); }
  });
  return processing;
}
async function cancel(job: Job) { if (busy.value) return; busy.value = true; try { await props.context.action(`${props.kind}Studio`, "cancelQueuedMedia", { id: job.id }); await processing; await processQueue(); } catch (cause) { error.value = message(cause); } finally { busy.value = false; } }
async function recover(job: Job) { if (busy.value) return; busy.value = true; error.value = ""; try { await enqueue([job], true); await save(); } catch (cause) { error.value = message(cause); } finally { busy.value = false; void processQueue(); } }
async function retry(job: Job) { if (busy.value) return; busy.value = true; error.value = ""; try { const next: Job = { ...JSON.parse(JSON.stringify(job)), id: crypto.randomUUID(), createdAt: Date.now(), startedAt: undefined, finishedAt: undefined, state: "notSubmitted", results: [], error: undefined }; await props.context.action(`${props.kind}Studio`, "validateMedia", { jobs: [{ id: next.id, request: next.request }] }); jobs.value.push(next); draft.selectedJobId = next.id; await save(); await enqueue([next]); } catch (cause) { error.value = message(cause); } finally { busy.value = false; void processQueue(); } }
async function addFiles(files: File[]) { if (busy.value || !ready.value) return; busy.value = true; try { for (const file of files) { if (!/^(image|video)\//.test(getMediaMimeType(file)) && !/\.txt$/i.test(file.name)) throw new Error("Chỉ nhận ảnh, video và tệp .txt."); if (/\.txt$/i.test(file.name) && file.size > 100000) throw new Error("Tài liệu văn bản tham chiếu tối đa 100 KB."); const reference = await props.context.upload(file); if (!draft.references.some(item => item.path === reference.path)) draft.references.push(reference); } referencesVisible.value = true; await save(); } catch (cause) { error.value = message(cause); } finally { busy.value = false; } }
async function chooseFiles(event: Event) { const input = event.target as HTMLInputElement; await addFiles([...input.files ?? []]); input.value = ""; }
async function dropFiles(event: DragEvent) { if (!event.dataTransfer?.files.length) return; event.preventDefault(); await addFiles([...event.dataTransfer.files]); }
async function pickAssets() { try { for (const item of await props.context.pickAssets("image/*,video/*,text/plain")) if (!draft.references.some(ref => ref.path === item.path)) draft.references.push(item); referencesVisible.value = true; await save(); } catch (cause) { error.value = message(cause); } }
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
  --studioRadius: 14px;
  container-type: inline-size;
  display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 560px; height: 100%; gap: 12px; overflow: hidden; color: var(--el-text-color-primary); font-family: inherit;
  &.embeddedStudio { height: 760px; flex: none; }
  .studioHeader { display: flex; flex-shrink: 0; justify-content: space-between; align-items: center; gap: 12px; padding: 2px; }
  .studioTitle { display: flex; align-items: center; gap: 12px; min-width: 0; h1 { margin: 0; font-size: 23px; line-height: 1.4; letter-spacing: -.4px; } p { margin: 3px 0 0; color: var(--el-text-color-secondary); font-size: 12px; } }
  .studioMark { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 13px; background: var(--el-color-primary-light-9); color: var(--el-color-primary); flex-shrink: 0; }
  .headerActions,.referenceActions,.resultActions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; :deep(.el-button) { margin-left: 0; } }
  .studioNotice { flex-shrink: 0; max-height: 98px; overflow: auto; :deep(.el-alert__title) { white-space: pre-wrap; line-height: 1.5; overflow-wrap: anywhere; } }
  .studioBody { flex: 1; min-height: 0; display: grid; grid-template-columns: 280px minmax(0,1fr); gap: 14px; &.settingsClosed { grid-template-columns: minmax(0,1fr); } }
  .studioSettings { min-height: 0; overflow: auto; border: 1px solid var(--el-border-color-light); border-radius: var(--studioRadius); background: var(--el-bg-color-overlay); scrollbar-gutter: stable; }
  .settingsSection { padding: 16px; border-bottom: 1px solid var(--el-border-color-lighter); &:last-child { border-bottom: 0; } h2 { margin: 0; font-size: 13px; font-weight: 650; } > summary { cursor: pointer; font-size: 12px; font-weight: 650; } :deep(.el-checkbox) { max-width: 100%; height: auto; margin-top: 12px; .el-checkbox__label { white-space: normal; font-size: 12px; } } }
  .sectionHeading { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .fieldLabel { display: grid; gap: 7px; margin: 14px 0 0; font-size: 12px; font-weight: 600; .el-select,.el-input-number { width: 100%; } }
  .fieldHint { margin: 10px 0 0; color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.6; overflow-wrap: anywhere; }
  .studioOptions { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 0 10px; }
  .studioWorkspace { min-width: 0; min-height: 0; display: grid; grid-template-rows: minmax(0,1fr) auto; gap: 12px; }
  .studioStage { min-width: 0; min-height: 0; display: flex; flex-direction: column; border: 1px solid var(--el-border-color-light); border-radius: var(--studioRadius); background: var(--el-bg-color-overlay); overflow: auto; }
  .stageHeader { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--el-border-color-lighter); font-size: 11px; color: var(--el-text-color-secondary); }
  .resultHeading { display: flex; align-items: center; gap: 8px; min-width: 0; > span { overflow-wrap: anywhere; } }
  .stageMedia { display: flex; flex: 1; min-height: 140px; align-items: center; justify-content: center; padding: 12px 16px; background: var(--el-fill-color-extra-light); > .studioPreview { width: 100%; } :deep(img),:deep(video) { max-height: min(38dvh,420px); min-height: 0; } }
  .resultPlaceholder { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 140px; padding: 20px; color: var(--el-text-color-secondary); text-align: center; h2 { margin: 0; font-size: 17px; color: var(--el-text-color-primary); } p { max-width: 600px; margin: 0; font-size: 12px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; } }
  .emptyStage { min-height: 220px; background: radial-gradient(ellipse at center,var(--el-color-primary-light-9),transparent 65%); }
  .emptyMark { display: grid; place-items: center; padding: 18px; border-radius: 22px; background: var(--el-bg-color-overlay); color: var(--el-color-primary); margin-bottom: 6px; }
  .stageDetails { padding: 12px 16px; display: grid; gap: 9px; border-top: 1px solid var(--el-border-color-lighter); > small { color: var(--el-text-color-secondary); font-size: 11px; } details { max-height: 160px; overflow: auto; font-size: 12px; } summary { cursor: pointer; overflow-wrap: anywhere; } .jobSummary { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } }
  .jobPrompt,.incomingText { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; line-height: 1.6; }
  .studioError { color: var(--el-color-danger); white-space: pre-wrap; font-size: 12px; margin: 0; }
  .studioComposer { min-width: 0; max-height: 50dvh; overflow: auto; padding: 12px 14px; border: 1px solid var(--el-border-color); border-radius: var(--studioRadius); background: var(--el-bg-color-overlay); box-shadow: 0 6px 24px #00000006; }
  .composerToolbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 10px; > .fieldHint { margin: 0; max-width: 36%; text-align: end; } }
  .promptLabel { display: block; font-size: 11px; font-weight: 600; margin-bottom: 6px; }
  .composerFooter { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; }
  .createButton { min-width: 125px; height: 38px; font-weight: 650; }
  .studioEstimate { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; color: var(--el-text-color-secondary); font-size: 11px; small { flex-basis: 100%; line-height: 1.5; } }
  .referencePanel { margin: 0 0 10px; padding: 10px; border: 1px solid var(--el-border-color-lighter); border-radius: 9px; background: var(--el-fill-color-extra-light); }
  .referenceArea { display: flex; gap: 9px; overflow-x: auto; padding-bottom: 5px; .referenceItem { position: relative; flex: 0 0 76px; width: 76px; small { display: block; max-width: 76px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 4px; font-size: 10px; } > .el-button { position: absolute; top: 2px; right: 2px; } } .referenceAdd { flex: 0 0 76px; display: grid; place-content: center; justify-items: center; gap: 6px; width: 76px; height: 76px; color: var(--el-text-color-secondary); border: 1px dashed var(--el-border-color); border-radius: 9px; background: var(--el-bg-color-overlay); cursor: pointer; font: inherit; font-size: 10px; &:disabled { cursor: default; opacity: .6; } } }
  .referenceActions { small { font-size: 10px; color: var(--el-text-color-secondary); } }
  .promptTransfer { padding: 10px; margin-bottom: 10px; border: 1px solid var(--el-color-primary-light-7); border-radius: 9px; font-size: 12px; details { max-height: 120px; overflow: auto; margin: 8px 0; } }
  .draftVersion { display: grid; gap: 6px; margin-top: 10px; font-size: 11px; .incomingText { max-height: 150px; overflow: auto; } }
  .spinning { animation: studioSpin 1.2s linear infinite; }
}
.fieldLabel { display: grid; gap: 7px; margin: 14px 0 8px; font-size: 12px; font-weight: 600; .el-select { width: 100%; } }
.historyToolbar { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; color: var(--el-text-color-secondary); font-size: 12px; .el-select { width: 180px; } }
.taskList { display: grid; max-height: 55dvh; overflow: auto; }
.taskRow { display: flex; gap: 12px; align-items: center; padding: 12px; width: 100%; text-align: start; cursor: pointer; border: 0; border-bottom: 1px solid var(--el-border-color-light); border-radius: 9px; background: transparent; color: var(--el-text-color-primary); font: inherit; &.selected { background: var(--el-color-primary-light-9); } .taskDescription { flex: 1; min-width: 0; display: grid; gap: 4px; strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; } small { color: var(--el-text-color-secondary); font-size: 11px; } } .taskIcon { color: var(--el-text-color-secondary); } }
@container (max-width: 760px) {
  .mediaStudio .studioHeader { flex-wrap: wrap; }
  .mediaStudio .studioBody { grid-template-columns: minmax(0,1fr); grid-template-rows: auto minmax(0,1fr); &.settingsClosed { grid-template-rows: minmax(0,1fr); } }
  .mediaStudio .studioSettings { max-height: 180px; }
  .mediaStudio .studioTitle h1 { font-size: 20px; }
  .mediaStudio .composerToolbar { flex-wrap: wrap; > .fieldHint { max-width: 100%; } }
  .mediaStudio .composerFooter { align-items: end; }
}
@media (prefers-reduced-motion: reduce) { .mediaStudio .spinning { animation: none; } }
@keyframes studioSpin { to { transform: rotate(360deg); } }
</style>
