<template>
  <section class="studioPanel" :aria-label="title">
    <header class="studioHeader"><div><h1>{{ title }}</h1><p>Dùng chung mô hình AI và tài nguyên với Toonflow.</p></div><button :disabled="busy" @click="loadModels">Làm mới mô hình</button></header>
    <p v-if="error" class="studioError" role="alert">{{ error }}</p>
    <section v-if="incomingPrompt" class="workflowSettings" aria-label="Prompt từ thư viện"><strong>{{ incomingPrompt.title || 'Prompt từ thư viện' }}</strong><p>Bản nháp hiện tại có nội dung. Áp dụng mẫu sẽ thay prompt{{ incomingPrompt.replaceReferences ? ' và danh sách ảnh tham chiếu' : '' }}; model và thông số được giữ nguyên.</p><button :disabled="busy || !ready" @click="applyIncoming">Áp dụng mẫu</button><button @click="skipIncoming">Bỏ qua mẫu này</button></section>
    <details class="workflowSettings"><summary>Cài đặt từng bước và ngữ cảnh</summary>
      <label>Tài liệu phong cách dùng cho mọi tác vụ<textarea v-model="draft.style" rows="5" @change="save" /></label>
      <label>Yêu cầu viết lại prompt<textarea v-model="draft.instructions" rows="4" @change="save" /></label>
      <label>Mô hình viết prompt<select v-model="draft.textModel" @change="save"><option value="">Chọn mô hình văn bản</option><option v-for="item in textModels" :key="modelKey(item)" :value="modelKey(item)">{{ item.providerLabel }} · {{ item.label }}</option></select></label>
      <label>Số tác vụ tạo mỗi lần<input v-model.number="draft.count" type="number" min="1" max="100" @change="save" /></label>
      <label><input v-model="draft.batch" type="checkbox" @change="save" /> Mỗi dòng prompt là một tác vụ riêng</label>
      <p>Mỗi tác vụ gửi lại toàn bộ tài liệu và danh sách tham chiếu. Nội dung tệp văn bản được đặt trước yêu cầu tạo.</p>
    </details>
    <section class="studioHistory" aria-label="Lịch sử tác vụ">
      <p v-if="!jobs.length">Chưa có tác vụ. Kết quả sẽ được lưu trong workspace hiện tại.</p>
      <article v-for="job in visibleJobs" :key="job.id" class="studioJob">
        <header><strong>{{ stateLabels[job.state] }}</strong><time>{{ new Date(job.createdAt).toLocaleString('vi-VN') }}</time></header>
        <p class="jobPrompt">{{ job.prompt }}</p><small>{{ job.modelLabel }} · {{ job.request.ratio || 'Tỷ lệ mặc định' }} · {{ job.request.resolution || job.request.size || 'Độ phân giải mặc định' }}{{ job.request.duration ? ` · ${job.request.duration} giây` : '' }}</small>
        <details><summary>Xem đầy đủ yêu cầu đã gửi</summary><p class="jobPrompt">{{ job.request.prompt }}</p></details>
        <p v-if="job.error" class="studioError" role="alert">{{ job.error }}</p>
        <div v-for="result in job.results" :key="result.path" class="studioResult"><studioPreview :context="context" :media="result" :label="job.prompt" /><button @click="context.saveAsset(result)">Lưu vào thư viện</button><button @click="sendToCanvas([result])">Đưa lên Canvas</button><button v-if="kind === 'image'" @click="useReference(result)">Dùng làm tham chiếu</button></div>
        <button v-if="job.state === 'pending' || job.state === 'running' || job.state === 'interrupted'" @click="cancel(job)">Hủy tác vụ</button>
        <button v-if="job.state === 'interrupted'" :disabled="busy" @click="recover(job)">Kết nối lại tác vụ</button>
        <button v-if="job.state === 'failed' || job.state === 'cancelled'" :disabled="busy" @click="retry(job)">Tạo lại</button>
      </article>
      <button v-if="jobs.length > shown" @click="shown += 20">Xem thêm lịch sử</button>
    </section>
    <form class="studioComposer" @submit.prevent="submit" @dragover.prevent @drop.prevent="dropFiles">
      <div class="studioReferences"><span v-for="(item, index) in draft.references" :key="item.path">{{ index + 1 }}. {{ item.label }} <button type="button" :aria-label="`Bỏ tham chiếu ${item.label}`" @click="draft.references.splice(index, 1); save()">×</button></span></div>
      <label>Prompt tạo {{ kind === 'image' ? 'ảnh' : 'video' }}<textarea v-model="draft.prompt" rows="4" placeholder="Mô tả đầy đủ nhân vật, bối cảnh, hành động và phong cách…" required @change="save" /></label>
      <div class="studioOptions">
        <label>Mô hình<select v-model="draft.model" required @change="save"><option value="">Chọn mô hình {{ kind === 'image' ? 'ảnh' : 'video' }}</option><option v-for="item in models" :key="modelKey(item)" :value="modelKey(item)">{{ item.providerLabel }} · {{ item.label }}</option></select></label>
        <label>Tỷ lệ<select v-model="draft.ratio" @change="save"><option value="">Mặc định của mô hình</option><option v-for="item in ratios" :key="item">{{ item }}</option></select></label>
        <label>{{ kind === 'image' ? 'Kích thước ảnh' : 'Độ phân giải' }}<select v-model="draft.size" @change="save"><option value="">Mặc định của mô hình</option><option v-for="item in sizes" :key="item">{{ item }}</option></select></label>
        <label v-if="kind === 'video'">Thời lượng<select v-model="draft.duration" @change="save"><option value="">Mặc định của mô hình</option><option v-for="item in durations" :key="item" :value="item">{{ item }} giây</option></select></label>
        <label v-if="kind === 'video'">Chế độ tham chiếu<select v-model="draft.mode" @change="save"><option v-for="item in modes" :key="JSON.stringify(item.value)" :value="item.value">{{ item.label }}</option></select></label>
        <modelForm v-model="draft.other" :rules="selected?.rules" :disabled="busy" @update:modelValue="save" />
      </div>
      <div class="composerActions"><input ref="fileInput" hidden type="file" multiple accept="image/*,video/*,.txt,text/plain" @change="chooseFiles" /><button type="button" :disabled="busy" @click="fileInput?.click()">Thêm tệp tham chiếu</button><button type="button" :disabled="busy" @click="pickAssets">Chọn từ kho</button><button type="button" :disabled="busy || !draft.prompt.trim()" @click="rewrite">Viết lại prompt</button><button type="submit" class="createButton" :disabled="busy || !selected">{{ busy ? 'Đang lưu…' : 'Tạo' }}</button></div>
    </form>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onScopeDispose, reactive, ref, shallowRef } from "vue";
import type { NodeAiModel, NodeMediaModel, NodeMediaResult, NodeVideoRequest } from "@toonflow/nodes-scaffold/nodeAi";
import type { StudioContext, StudioReference } from "../studioContext";
import modelForm from "./modelForm.vue";
import studioPreview from "./studioPreview.vue";
import { getMediaMimeType } from "../mediaTypes";
import { pendingPrompt, finishPrompt, type PromptTransfer } from "../promptTransfer";
const props = defineProps<{ kind: "image" | "video"; context: StudioContext }>();
type Job = { id: string; createdAt: number; prompt: string; modelLabel: string; state: "pending" | "running" | "interrupted" | "succeeded" | "failed" | "cancelled"; request: NodeVideoRequest & { size?: string }; results: NodeMediaResult[]; error?: string };
const title = computed(() => props.kind === "image" ? "Xưởng tạo ảnh" : "Xưởng tạo video");
const stateLabels = { pending: "Đang chờ", running: "Đang tạo", interrupted: "Chờ kết nối lại", succeeded: "Hoàn thành", failed: "Thất bại", cancelled: "Đã hủy" };
const defaultInstructions = "Viết prompt tạo sản phẩm hoàn chỉnh, chi tiết và nhất quán. Đọc toàn bộ tài liệu phong cách và các tham chiếu trước. Mỗi tác vụ là cuộc trò chuyện độc lập; không được giả định có trí nhớ. Giữ đúng đối tượng, bố cục, tỷ lệ, thời lượng và yêu cầu gốc. Chỉ trả prompt hoàn chỉnh.";
const draft = reactive({ prompt: "", style: "", instructions: defaultInstructions, model: "", textModel: "", ratio: "", size: "", duration: "" as number | "", mode: "text" as NonNullable<NodeVideoRequest["mode"]>, count: 1, batch: false, references: [] as StudioReference[], other: {} as Record<string, unknown> });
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
const visibleJobs = computed(() => [...jobs.value].reverse().slice(0, shown.value));
const error = ref("");
const busy = ref(false);
const ready = ref(false);
const fileInput = ref<HTMLInputElement>();
const path = `studioHistory/${props.kind}Studio.json`;
let saveQueue = Promise.resolve();
let processing = false;
let disposed = false;
let snapshot: Awaited<ReturnType<StudioContext["files"]["readTextSnapshot"]>>;
const lifetime = new AbortController();
onScopeDispose(() => { disposed = true; lifetime.abort(); });
function modelKey(item: { providerId: string; modelId: string; routeId?: string }) { return JSON.stringify([item.providerId, item.routeId ?? item.modelId]); }
function message(cause: unknown) {
  const detail = (cause as { response?: { data?: { message?: unknown } } } | null)?.response?.data?.message;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (cause instanceof SyntaxError) return "Tệp cấu hình hoặc lịch sử không phải JSON hợp lệ. Dữ liệu gốc được giữ nguyên.";
  return cause instanceof Error ? cause.message : "Không thực hiện được thao tác. Vui lòng thử lại.";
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
  try { const [media, text] = await Promise.all([props.context.ai.getMediaModels(undefined, true), props.context.ai.getModels(undefined, true)]); models.value = media.filter(item => item.type === props.kind); textModels.value = text; }
  catch (cause) { error.value = message(cause); }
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
    } else {
      await props.context.files.writeJson(path, { version: 1, draft, jobs: [] }, true);
      snapshot = await props.context.files.readTextSnapshot(path);
    }
    ready.value = true;
    await loadModels();
    try { incomingPrompt.value = pendingPrompt(props.context.directory, props.kind); if (incomingPrompt.value && !draft.prompt.trim()) await applyIncoming(); }
    catch (cause) { error.value = message(cause); }
    void processQueue();
  } catch (cause) { error.value = message(cause); }
});
async function applyIncoming() {
  const incoming = incomingPrompt.value;
  if (!incoming || !ready.value || busy.value) return;
  try { draft.prompt = incoming.prompt; if (incoming.replaceReferences) draft.references = incoming.references; await save(); finishPrompt(incoming); incomingPrompt.value = undefined; }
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
async function submit() {
  if (busy.value) return;
  busy.value = true; error.value = "";
  try {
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
    for (const prompt of input) for (let index = 0; index < draft.count; index++) {
      const request: Job["request"] = { directory: props.context.directory, providerId: model.providerId, modelId: model.routeId ?? model.modelId, prompt: await documentPrompt(prompt), outputDirectory: `assets/${props.kind}Studio`, other: JSON.parse(JSON.stringify(draft.other)) };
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
    jobs.value.push(...requests); await save(); void processQueue();
  } catch (cause) { error.value = message(cause); }
  finally { busy.value = false; }
}
async function processQueue() {
  if (processing || disposed) return;
  processing = true;
  try {
    for (const job of jobs.value.filter(item => item.state === "running")) await run(job, true);
    while (!disposed) { const job = jobs.value.find(item => item.state === "pending"); if (!job) break; await run(job, false); }
  } finally { processing = false; }
}
async function run(job: Job, resume: boolean) {
  if (disposed) return;
  let failed = false;
  try {
    job.state = "running"; job.error = undefined; await save();
    const options = { taskId: job.id, nodeId: `${props.kind}Studio`, isCancelled: () => job.state === "cancelled", onStatus: (status: { state?: string; result?: { code: number } }) => { failed = status.state === "failed" || status.result?.code === 404; if (status.state === "cancelled") job.state = "cancelled"; } };
    const result = resume ? await props.context.ai.resumeMedia(props.context.directory, job.id, lifetime.signal, options)
      : props.kind === "image" ? await props.context.ai.generateImage(job.request, lifetime.signal, options) : await props.context.ai.generateVideo(job.request, lifetime.signal, options);
    if ((job.state as Job["state"]) !== "cancelled") { job.results = result; job.state = "succeeded"; try { await props.context.onResult?.(result); } catch (cause) { job.error = `Sản phẩm đã tạo, nhưng chưa cập nhật được nút Canvas: ${message(cause)}`; } }
  } catch (cause) {
    if (disposed) return;
    if (job.state !== "cancelled") { job.state = failed || (cause as { mediaTaskRejected?: boolean; status?: number }).mediaTaskRejected || (cause as { status?: number }).status === 404 ? "failed" : "interrupted"; job.error = message(cause); }
  }
  if (!disposed) await save();
}
async function cancel(job: Job) { try { if (job.state !== "pending") await props.context.ai.cancelMedia(props.context.directory, job.id); job.state = "cancelled"; await save(); } catch (cause) { error.value = message(cause); } }
async function recover(job: Job) { await run(job, true); }
async function retry(job: Job) { jobs.value.push({ ...JSON.parse(JSON.stringify(job)), id: crypto.randomUUID(), createdAt: Date.now(), state: "pending", results: [], error: undefined }); await save(); void processQueue(); }
async function addFiles(files: File[]) { try { for (const file of files) { if (!/^(image|video)\//.test(getMediaMimeType(file)) && !/\.txt$/i.test(file.name)) throw new Error("Chỉ nhận ảnh, video và tệp .txt."); if (/\.txt$/i.test(file.name) && file.size > 100000) throw new Error("Tài liệu văn bản tham chiếu tối đa 100 KB."); draft.references.push(await props.context.upload(file)); } await save(); } catch (cause) { error.value = message(cause); } }
async function chooseFiles(event: Event) { const input = event.target as HTMLInputElement; await addFiles([...input.files ?? []]); input.value = ""; }
async function dropFiles(event: DragEvent) { await addFiles([...event.dataTransfer?.files ?? []]); }
async function pickAssets() { try { draft.references.push(...await props.context.pickAssets("image/*,video/*,text/plain")); await save(); } catch (cause) { error.value = message(cause); } }
async function rewrite() {
  const model = textModels.value.find(item => modelKey(item) === draft.textModel);
  if (!model) { error.value = "Hãy chọn mô hình viết prompt trong cài đặt từng bước."; return; }
  busy.value = true;
  try { const result = await props.context.ai.generate({ providerId: model.providerId, modelId: model.routeId ?? model.modelId, directory: props.context.directory, systemPrompt: draft.instructions, prompt: await documentPrompt(draft.prompt), references: references.value.filter(item => /^(image|video)\//.test(item.mimeType)).map(item => ({ dataType: item.mimeType.startsWith("image/") ? "IMAGE" as const : "VIDEO" as const, value: { url: item.path, mimeType: item.mimeType } })), signal: lifetime.signal }); draft.prompt = result.text; await save(); }
  catch (cause) { error.value = message(cause); } finally { busy.value = false; }
}
async function sendToCanvas(results: NodeMediaResult[]) { try { await props.context.sendCanvas(results); } catch (cause) { error.value = message(cause); } }
async function useReference(result: NodeMediaResult) { draft.references.push({ ...result, label: result.path.split("/").at(-1) ?? "Ảnh tham chiếu" }); await save(); }
</script>
<style scoped lang="scss">
.studioPanel {
  display: flex; flex: 1; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; gap: 16px; color: var(--el-text-color-primary);
  button, select, textarea, input { font: inherit; color: inherit; }
  button, select, textarea, input[type="number"] { border: 1px solid var(--el-border-color); border-radius: 9px; padding: 9px 12px; background: var(--el-bg-color-overlay); }
  button { cursor: pointer; } button:disabled { cursor: default; opacity: .5; }
  label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; }
  textarea { resize: vertical; min-width: 0; width: 100%; box-sizing: border-box; }
  .studioHeader, .studioJob > header, .composerActions { display: flex; justify-content: space-between; gap: 10px; align-items: center; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 25px; } p { margin: 8px 0; } time, small { color: var(--el-text-color-secondary); }
  .studioError { color: var(--el-color-danger); white-space: pre-wrap; }
  .workflowSettings { padding: 12px; max-height: 35dvh; overflow: auto; flex-shrink: 0; border: 1px solid var(--el-border-color); border-radius: 12px; label { margin-top: 12px; } summary { cursor: pointer; } }
  .studioHistory { flex: 1; min-height: 80px; overflow: auto; padding: 2px; }
  .studioJob { padding: 16px; margin-bottom: 12px; border: 1px solid var(--el-border-color); border-radius: 12px; background: var(--el-bg-color-overlay); > button { margin: 8px 8px 0 0; } }
  .jobPrompt { white-space: pre-wrap; overflow-wrap: anywhere; }
  .studioResult { max-width: 640px; margin-top: 12px; button { margin: 6px; } }
  .studioComposer { position: sticky; bottom: 0; z-index: 2; flex-shrink: 0; max-height: 60dvh; overflow: auto; padding: 18px; border: 1px solid var(--el-border-color); border-radius: 18px; background: var(--el-bg-color-overlay); box-shadow: 0 -4px 22px rgb(0 0 0 / 5%); }
  .studioReferences { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; span { border-radius: 8px; padding: 3px 8px; background: var(--el-fill-color-light); } button { border: 0; padding: 3px; } }
  .studioOptions { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 10px; margin: 12px 0; }
  .createButton { background: var(--el-color-primary); color: white; margin-inline-start: auto; }
  @media (max-width: 650px) { .studioComposer { padding: 10px; } .composerActions button { flex: 1; } }
}
</style>
