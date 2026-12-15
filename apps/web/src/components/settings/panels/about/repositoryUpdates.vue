<template>
  <section class="repositoryUpdates" aria-label="Cập nhật ứng dụng">
    <header><h3>Cập nhật ứng dụng</h3><span v-if="status?.runningBuild?.commit">Server đang chạy: <code :title="status.runningBuild.commit">{{ shortCommit(status.runningBuild.commit) }}</code></span></header>
    <details v-if="status?.runningBuild" class="buildDetails"><summary>Thông tin phiên bản đang chạy</summary><dl class="buildIdentity">
      <dt>Commit nguồn đã áp dụng</dt><dd><code :title="status.runningBuild.sourceCommit">{{ shortCommit(status.runningBuild.sourceCommit) }}</code></dd>
      <dt>Commit của bản build đang chạy</dt><dd><code :title="status.runningBuild.commit">{{ shortCommit(status.runningBuild.commit) }}</code></dd>
      <dt>Mã bản build</dt><dd><code :title="status.runningBuild.id">{{ status.runningBuild.id }}</code></dd>
      <dt>Biên dịch lúc</dt><dd>{{ dateTime(status.runningBuild.builtAt) }}</dd>
      <dt>Git trong thư mục mã nguồn</dt><dd><code :title="status.currentCommit">{{ shortCommit(status.currentCommit) }}</code></dd>
    </dl></details>
    <p v-else-if="status">Bản server này chưa có thông tin build được đóng gói. Git trong thư mục: <code>{{ shortCommit(status.currentCommit) }}</code>. Cập nhật để xác nhận chính xác bản đang chạy.</p>
    <p v-if="status?.runningBuild?.commit && status.currentCommit !== status.runningBuild.commit" role="status">Git trong thư mục đã khác bản build đang chạy. Thông tin server ở trên lấy từ chính chương trình đã khởi động.</p>
    <p v-if="status?.runningBuild?.localChanges" role="status">Thư mục mã nguồn có tệp chưa commit tại thời điểm biên dịch bản này.</p>
    <p v-if="status && !status.supported" role="status">{{ status.reason }}</p>
    <p v-else-if="status && !status.managed" role="status">Khởi động bằng <code>bun run start:server</code> để bật tự chạy lại server và khôi phục khi cập nhật lỗi.</p>
    <p v-if="status?.localChanges" role="status">Có sửa đổi cục bộ chưa commit. Ứng dụng sẽ tự sao lưu và ghép lại mã nguồn; các tệp đóng gói được biên dịch lại. Không cần Git stash.</p>
    <div class="sourceGrid">
      <article v-for="source in sources" :key="source.id">
        <h4>{{ source.label }}</h4><a :href="`https://github.com/${source.repository}`" target="_blank" rel="noopener noreferrer">{{ source.repository }}</a>
        <label v-if="source.id === 'custom'">Nhánh cập nhật<input v-model="branch" :disabled="working || !!status?.job?.running" spellcheck="false" /></label>
        <p>{{ source.id === 'official' ? 'Kiểm tra bản phát hành của tác giả và ghép với phần tùy chỉnh trước khi áp dụng.' : 'Kiểm tra commit mới trên đúng nhánh của repo ứng dụng, kể cả khi số phiên bản không đổi.' }}</p>
        <template v-if="status?.sources[source.id]">
          <p class="sourceStatus"><strong :class="{ available: status.sources[source.id]!.available }">{{ status.sources[source.id]!.available ? 'Có thay đổi mới' : 'Đã có thay đổi của bản này' }}</strong><span>{{ status.sources[source.id]!.version || status.sources[source.id]!.branch }} · <code>{{ status.sources[source.id]!.commit.slice(0, 10) }}</code></span></p>
          <ul v-if="status.sources[source.id]!.changes.length"><li v-for="change in status.sources[source.id]!.changes" :key="change">{{ change }}</li></ul>
        </template>
        <div class="sourceActions">
          <el-button :loading="checking === source.id" :disabled="working || !!status?.job?.running || !status?.supported" @click="check(source.id)">{{ source.id === 'official' ? 'Kiểm tra tác giả' : 'Kiểm tra bản tùy chỉnh' }}</el-button>
          <el-button type="primary" :disabled="working || !!status?.job?.running || !status?.managed || !status?.sources[source.id]?.available || source.id === 'custom' && status.sources.custom?.branch !== branch" @click="apply(source.id)">Cập nhật và chạy lại</el-button>
        </div>
      </article>
    </div>
    <div v-if="status?.job" class="jobStatus" :class="{ jobFailed: !!status.job.error }">
      <div class="jobHeading"><strong aria-live="polite">{{ status.job.phase }}</strong><span v-if="stepIndex >= 0" class="stepCount">Bước {{ stepIndex + 1 }}/{{ steps.length }}</span></div>
      <p v-if="status.job.running && status.job.waitingFor" role="status">Còn {{ status.job.waitingFor.media }} tác vụ media và {{ status.job.waitingFor.requests }} {{ status.job.waitingFor.legacy ? 'kết nối trên server cũ' : 'yêu cầu ghi dữ liệu' }} đang hoạt động.</p>
      <ol v-if="stepIndex >= 0" ref="stepRail" class="updateSteps" tabindex="0" aria-label="Các bước cập nhật, cuộn ngang để xem tất cả"><li v-for="(step, index) in steps" :key="step.id" :class="{ done: index < stepIndex || status.job.step === 'complete', active: index === stepIndex && status.job.running, failed: index === stepIndex && !!status.job.error }" :aria-current="index === stepIndex ? 'step' : undefined"><span class="stepNumber" aria-hidden="true">{{ index === stepIndex && status.job.error ? '×' : index < stepIndex || status.job.step === 'complete' ? '✓' : index + 1 }}</span><span class="stepLabel">{{ step.label }}</span></li></ol>
      <dl class="jobFacts"><div><dt>Commit đang cập nhật</dt><dd><code :title="status.job.candidate?.commit">{{ shortCommit(status.job.candidate?.commit) }}</code></dd></div><div v-if="status.job.mergedCommit"><dt>Sau khi ghép</dt><dd><code :title="status.job.mergedCommit">{{ shortCommit(status.job.mergedCommit) }}</code></dd></div><div v-if="status.job.startedAt"><dt>Tổng thời gian</dt><dd>{{ duration((status.job.finishedAt || now) - status.job.startedAt) }}</dd></div><div v-if="status.job.running && status.job.phaseStartedAt"><dt>Giai đoạn hiện tại</dt><dd>{{ duration(now - status.job.phaseStartedAt) }}</dd></div></dl>
      <details v-if="status.job.sourceBackup" class="backupDetails"><summary>Bản sao mã nguồn cục bộ</summary><p>{{ status.job.sourceBackup }}</p></details>
      <p v-if="status.job.error" role="alert">{{ status.job.error }}</p>
      <p v-if="status.job.running">Có thể đóng bảng này. Tiến trình cập nhật vẫn tiếp tục; server sẽ tạm ngắt kết nối lúc chuyển phiên bản.</p>
      <details @toggle="toggleLog"><summary>Nhật ký cập nhật</summary>
        <p v-if="status.job.currentCommand">Lệnh đang chạy: <code>{{ status.job.currentCommand }}</code></p>
        <p v-if="log?.lastOutputAt">Đầu ra mới nhất: {{ dateTime(log.lastOutputAt) }}<template v-if="status.job.running"> · {{ duration(now - log.lastOutputAt) }} trước</template></p>
        <p v-if="log?.truncated">Đang hiển thị phần cuối nhật ký, tối đa 64 KB.</p>
        <p v-if="logError" role="alert">{{ logError }}</p>
        <pre tabindex="0" aria-label="Nội dung nhật ký cập nhật">{{ log?.text || 'Chưa có dòng nhật ký. Nội dung sẽ tự làm mới khi bảng này đang mở.' }}</pre>
      </details>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="cleanupActions"><el-button :loading="listing" :disabled="working || !!status?.job?.running" @click="listEntries">Dọn bản chương trình và bản sao dữ liệu cũ</el-button></div>
    <template v-if="entries">
      <p>Danh sách chỉ gồm bản chương trình và bản sao dữ liệu do trình cập nhật tạo. Bản đang chạy và bản dành cho khôi phục được bảo vệ.</p>
      <p v-if="!entries.length">Chưa có bản cũ để dọn.</p>
      <div v-for="entry in entries" :key="entry.id" class="cleanupEntry"><div><strong>{{ entry.type === 'versions' ? 'Bản chương trình' : 'Bản sao dữ liệu' }}</strong><p>{{ entry.path }}</p><span>{{ bytes(entry.bytes) }}{{ entry.protected ? ' · Được bảo vệ' : '' }}</span></div><el-button type="danger" plain :disabled="entry.protected || working || !!status?.job?.running" @click="chooseDelete(entry)">Xóa</el-button></div>
    </template>
    <el-dialog v-model="deleteVisible" title="Xóa mục đã chọn" width="min(600px, 95vw)" appendToBody>
      <template v-if="selected"><p>{{ selected.type === 'snapshots' ? 'Thao tác này xóa bản sao dữ liệu cũ, gồm cấu hình và dữ liệu đã được sao lưu trong thư mục dưới đây.' : 'Thao tác này xóa thư mục chương trình cũ dưới đây.' }}</p><p class="deletePath">{{ selected.path }}</p><p>Dung lượng: {{ bytes(selected.bytes) }}. Không thể hoàn tác.</p><label>Nhập <code>XÓA {{ selected.id }}</code> để xác nhận<input v-model="confirmation" autocomplete="off" /></label></template>
      <template #footer><el-button @click="deleteVisible = false">Hủy</el-button><el-button type="danger" :loading="working" :disabled="confirmation !== `XÓA ${selected?.id}`" @click="removeSelected">Xóa mục này</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import http from "@/lib/http";
type Source = "official" | "custom";
type Candidate = { available: boolean; version: string; commit: string; branch: string; changes: string[] };
type BuildInfo = { id: string; commit: string; sourceCommit?: string; builtAt: number; localChanges: boolean };
type Status = { supported: boolean; managed: boolean; reason: string; currentCommit: string; runningBuild?: BuildInfo | null; localChanges: boolean; branch: string; sources: Record<Source, Candidate | null>; job: { id: string; phase: string; running: boolean; error?: string; sourceBackup?: string; candidate?: { commit: string }; mergedCommit?: string; startedAt?: number; phaseStartedAt?: number; finishedAt?: number; step?: string; currentCommand?: string; waitingFor?: { media: number; requests: number; legacy: boolean } } | null };
type UpdateLog = { id?: string; text: string; truncated: boolean; lastOutputAt: number | null };
type Entry = { id: string; type: string; path: string; bytes: number; protected: boolean };
const sources: { id: Source; label: string; repository: string }[] = [{ id: "official", label: "Bản từ tác giả gốc", repository: "HBAI-Ltd/Toonflow-app" }, { id: "custom", label: "Bản ứng dụng tùy chỉnh", repository: "mktminhqpbga-glitch/ToonFlow-App" }];
const status = ref<Status>(); const branch = ref(""); const checking = ref<Source>(); const working = ref(false); const error = ref("");
const listing = ref(false); const entries = ref<Entry[]>(); const selected = ref<Entry>(); const confirmation = ref(""); const deleteVisible = ref(false);
const steps = [{ id: "backupSource", label: "Sao lưu mã nguồn" }, { id: "downloadSource", label: "Tải bản mới" }, { id: "mergeSource", label: "Ghép sửa đổi" }, { id: "dependencies", label: "Cài thư viện" }, { id: "buildApplication", label: "Biên dịch ứng dụng" }, { id: "buildPlugins", label: "Biên dịch plugin" }, { id: "prepareSwitch", label: "Chờ tác vụ" }, { id: "backupData", label: "Sao lưu dữ liệu" }, { id: "activate", label: "Áp dụng plugin" }, { id: "verify", label: "Khởi động và xác nhận" }, { id: "complete", label: "Hoàn tất" }];
const stepIndex = computed(() => steps.findIndex(step => step.id === status.value?.job?.step));
const stepRail = ref<HTMLOListElement>();
watch([() => status.value?.job?.id, stepIndex], () => {
  const rail = stepRail.value;
  const active = rail?.querySelector<HTMLElement>('[aria-current="step"]');
  if (!rail || !active) return;
  rail.scrollTo({ left: Math.max(0, active.offsetLeft - (rail.clientWidth - active.offsetWidth) / 2), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}, { flush: "post" });
const now = ref(Date.now()); const log = ref<UpdateLog>(); const logError = ref("");
let showLog = false; let logLoading = false;
let disposed = false; let timer: ReturnType<typeof setTimeout> | undefined; let clock: ReturnType<typeof setInterval> | undefined; let waitingId = "";
const waitingKey = "toonflow:updateWaiting";
function rememberWaiting(id: string) { waitingId = id; try { if (id) sessionStorage.setItem(waitingKey, id); else sessionStorage.removeItem(waitingKey); } catch { /* State remains available in the open panel. */ } }
onScopeDispose(() => { disposed = true; clearTimeout(timer); clearInterval(clock); });
function shortCommit(value?: string) { return value ? value.slice(0, 10) : "Chưa ghi nhận"; }
function dateTime(value: number) { return new Date(value).toLocaleString("vi-VN"); }
function duration(value: number) { const seconds = Math.max(0, Math.floor(value / 1000)); return seconds >= 3600 ? `${Math.floor(seconds / 3600)} giờ ${Math.floor(seconds % 3600 / 60)} phút` : `${Math.floor(seconds / 60)} phút ${seconds % 60} giây`; }
async function readLog() {
  if (!showLog || logLoading || !status.value?.job) return;
  logLoading = true;
  try { const value = await http<UpdateLog>({ method: "GET", url: "/api/appUpdates/log", timeout: 10000 }); if (!disposed && value.id === status.value?.job?.id) { log.value = value; logError.value = ""; } }
  catch (cause) { if (!disposed) logError.value = message(cause); }
  finally { logLoading = false; }
}
function toggleLog(event: Event) { showLog = (event.target as HTMLDetailsElement).open; if (showLog) void readLog(); }
function message(cause: unknown) { return cause instanceof Error ? cause.message : "Không hoàn thành thao tác."; }
async function refresh() {
  try {
    const value = await http<Status>({ method: "GET", url: "/api/appUpdates/status", timeout: 10000 });
    if (disposed) return;
    status.value = value; if (!branch.value) branch.value = value.branch;
    if (value.job?.running && waitingId !== value.job.id) rememberWaiting(value.job.id);
    if (waitingId && value.job?.id === waitingId && !value.job.running) { rememberWaiting(""); if (!value.job.error) window.location.reload(); }
    else if (waitingId && value.job?.id !== waitingId) rememberWaiting("");
    if (error.value === "Chưa kết nối được server; đang thử lại…") error.value = "";
    if (log.value?.id !== value.job?.id) log.value = undefined;
    await readLog();
  } catch (cause) { if (!disposed) error.value = status.value?.job?.running ? "Chưa kết nối được server; đang thử lại…" : message(cause); }
}
async function poll() { await refresh(); if (!disposed) timer = setTimeout(poll, status.value?.job?.running ? 2000 : 10000); }
onMounted(() => { try { waitingId = sessionStorage.getItem(waitingKey) || ""; } catch { /* Continue without persisted browser state. */ } clock = setInterval(() => { now.value = Date.now(); }, 1000); void poll(); });
async function check(source: Source) { working.value = true; checking.value = source; error.value = ""; try { await http({ method: "POST", url: "/api/appUpdates/check", data: { source, ...(source === "custom" ? { branch: branch.value } : {}) }, timeout: 60000 }); await refresh(); } catch (cause) { error.value = message(cause); } finally { working.value = false; checking.value = undefined; } }
async function apply(source: Source) { const candidate = status.value?.sources[source]; if (!candidate?.available || working.value) return; working.value = true; error.value = ""; try { const job = await http<{ id: string }>({ method: "POST", url: "/api/appUpdates/apply", data: { source, commit: candidate.commit } }); rememberWaiting(job.id); await refresh(); } catch (cause) { error.value = message(cause); } finally { working.value = false; } }
async function listEntries() { listing.value = true; error.value = ""; try { entries.value = await http<Entry[]>({ method: "GET", url: "/api/appUpdates/entries", timeout: 120000 }); } catch (cause) { error.value = message(cause); } finally { listing.value = false; } }
function chooseDelete(entry: Entry) { selected.value = entry; confirmation.value = ""; deleteVisible.value = true; }
async function removeSelected() { if (!selected.value) return; working.value = true; error.value = ""; try { await http({ method: "POST", url: "/api/appUpdates/cleanup", data: { id: selected.value.id, confirmation: confirmation.value }, timeout: 120000 }); deleteVisible.value = false; await listEntries(); } catch (cause) { error.value = message(cause); } finally { working.value = false; } }
function bytes(value: number) { return value < 1048576 ? `${(value / 1024).toFixed(1)} KB` : value < 1073741824 ? `${(value / 1048576).toFixed(1)} MB` : `${(value / 1073741824).toFixed(2)} GB`; }
</script>
<style scoped lang="scss">
.repositoryUpdates {
  display: grid; gap: 16px; min-width: 0; margin: 20px 0; padding: 20px; border: 1px solid var(--el-border-color); border-radius: 16px;
  header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; > span { color: var(--el-text-color-secondary); font-size: 12px; } }
  h3,h4,p { margin: 0; }
  h3 { font-size: 16px; }
  p { line-height: 1.65; overflow-wrap: anywhere; font-size: 12px; }
  a { color: var(--el-color-primary); overflow-wrap: anywhere; font-size: 12px; }
  label { display: grid; gap: 7px; margin-top: 12px; font-size: 12px; }
  input { box-sizing: border-box; width: 100%; min-width: 0; padding: 9px 10px; color: var(--el-text-color-primary); border: 1px solid var(--el-border-color); border-radius: 8px; background: var(--el-bg-color); font: inherit; }
  summary { cursor: pointer; font-size: 12px; font-weight: 500; }
  .buildDetails { padding: 12px 14px; border: 1px solid var(--el-border-color-lighter); border-radius: 10px; background: var(--el-fill-color-extra-light); }
  .buildIdentity { display: grid; grid-template-columns: minmax(150px, auto) minmax(0, 1fr); gap: 8px 16px; margin: 12px 0 0; font-size: 12px; dt { color: var(--el-text-color-secondary); } dd { margin: 0; overflow-wrap: anywhere; } }
  .sourceGrid { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,260px),1fr)); gap: 12px; min-width: 0;
    article { display: flex; flex-direction: column; gap: 12px; min-width: 0; padding: 16px; border: 1px solid var(--el-border-color-light); border-radius: 12px; background: var(--el-bg-color-overlay); h4 { font-size: 13px; } label { margin: 0; } ul { margin: 0; padding-inline-start: 18px; font-size: 12px; line-height: 1.6; } }
  }
  .sourceStatus { display: grid; gap: 5px; strong { font-size: 12px; } .available { color: var(--el-color-primary); } > span { color: var(--el-text-color-secondary); } }
  .sourceActions { display: grid; gap: 8px; margin-top: auto; padding-top: 4px; .el-button { margin: 0; min-height: 34px; height: auto; padding: 8px 12px; white-space: normal; font-size: 12px; } }
  .jobStatus { min-width: 0; padding: 16px; border: 1px solid var(--el-color-primary-light-8); border-radius: 12px; background: var(--el-fill-color-extra-light);
    &.jobFailed { border-color: var(--el-color-danger-light-7); }
    .jobHeading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; strong { min-width: 0; font-size: 13px; line-height: 1.6; overflow-wrap: anywhere; } }
    .stepCount { flex-shrink: 0; padding: 4px 8px; border-radius: 6px; background: var(--el-color-primary-light-9); color: var(--el-color-primary); font-size: 11px; font-variant-numeric: tabular-nums; }
    .updateSteps { position: relative; display: flex; flex-wrap: nowrap; gap: 0; min-width: 0; margin: 16px 0; padding: 4px 0 10px; list-style: none; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: thin;
      &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 3px; border-radius: 6px; }
      li { position: relative; display: flex; flex: 0 0 auto; align-items: center; gap: 7px; padding: 6px 14px 6px 0; color: var(--el-text-color-secondary);
        &:not(:last-child)::after { content: ""; width: 18px; height: 1px; margin-left: 7px; background: var(--el-border-color); }
        .stepNumber { display: grid; place-items: center; flex-shrink: 0; width: 25px; height: 25px; border: 1px solid var(--el-border-color); border-radius: 50%; background: var(--el-bg-color-overlay); font-size: 11px; font-variant-numeric: tabular-nums; }
        .stepLabel { white-space: nowrap; font-size: 11px; }
        &.done { color: var(--el-color-success); .stepNumber { border-color: var(--el-color-success-light-5); background: var(--el-color-success-light-9); } &::after { background: var(--el-color-success-light-5); } }
        &.active { color: var(--el-color-primary); font-weight: 600; .stepNumber { border-color: var(--el-color-primary); background: var(--el-color-primary); color: var(--el-color-white); } }
        &.failed { color: var(--el-color-danger); .stepNumber { border-color: var(--el-color-danger); background: var(--el-color-danger); color: var(--el-color-white); } }
      }
    }
    .jobFacts { display: flex; flex-wrap: wrap; gap: 12px 24px; margin: 0; padding: 12px 0; border-top: 1px solid var(--el-border-color-lighter); dt { color: var(--el-text-color-secondary); font-size: 11px; } dd { margin: 5px 0 0; font-size: 12px; font-variant-numeric: tabular-nums; } }
    > p { margin-top: 12px; }
    details { margin-top: 12px; p { margin-top: 8px; } pre { max-height: 320px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; margin-bottom: 0; padding: 12px; font-size: 12px; line-height: 1.5; background: var(--el-bg-color); border: 1px solid var(--el-border-color); border-radius: 8px; } }
  }
  .cleanupActions { display: flex; flex-wrap: wrap; gap: 8px; .el-button { margin: 0; height: auto; min-height: 32px; white-space: normal; font-size: 12px; } }
  .cleanupEntry { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-top: 1px solid var(--el-border-color-light); padding-top: 10px; div { min-width: 0; } }
  [role="alert"] { color: var(--el-color-danger); }
}
@media (max-width: 600px) {
  .repositoryUpdates { padding: 14px; .buildIdentity { grid-template-columns: minmax(0, 1fr); gap: 4px; dd { margin-bottom: 8px; } } .jobStatus { padding: 12px; } }
}
.deletePath { overflow-wrap: anywhere; }
</style>
