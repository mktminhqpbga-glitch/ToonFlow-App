<template>
  <section class="repositoryUpdates" aria-label="Cập nhật ứng dụng">
    <header><h3>Cập nhật ứng dụng</h3><span v-if="status?.currentCommit">Commit đang chạy: <code>{{ status.currentCommit.slice(0, 10) }}</code></span></header>
    <p v-if="status && !status.supported" role="status">{{ status.reason }}</p>
    <p v-else-if="status && !status.managed" role="status">Khởi động bằng <code>bun run start:server</code> để bật tự chạy lại server và khôi phục khi cập nhật lỗi.</p>
    <p v-if="status?.localChanges" role="status">Có sửa đổi cục bộ chưa commit. Ứng dụng sẽ tự sao lưu và ghép lại mã nguồn; các tệp đóng gói được biên dịch lại. Không cần Git stash.</p>
    <div class="sourceGrid">
      <article v-for="source in sources" :key="source.id">
        <h4>{{ source.label }}</h4><a :href="`https://github.com/${source.repository}`" target="_blank" rel="noopener noreferrer">{{ source.repository }}</a>
        <label v-if="source.id === 'custom'">Nhánh cập nhật<input v-model="branch" :disabled="working || !!status?.job?.running" spellcheck="false" /></label>
        <p>{{ source.id === 'official' ? 'Kiểm tra bản phát hành của tác giả và ghép với phần tùy chỉnh trước khi áp dụng.' : 'Kiểm tra commit mới trên đúng nhánh của repo ứng dụng, kể cả khi số phiên bản không đổi.' }}</p>
        <template v-if="status?.sources[source.id]">
          <p><strong>{{ status.sources[source.id]!.available ? 'Có thay đổi mới' : 'Đã có thay đổi của bản này' }}</strong> · {{ status.sources[source.id]!.version || status.sources[source.id]!.branch }} · <code>{{ status.sources[source.id]!.commit.slice(0, 10) }}</code></p>
          <ul v-if="status.sources[source.id]!.changes.length"><li v-for="change in status.sources[source.id]!.changes" :key="change">{{ change }}</li></ul>
        </template>
        <div class="sourceActions">
          <el-button :loading="checking === source.id" :disabled="working || !!status?.job?.running || !status?.supported" @click="check(source.id)">{{ source.id === 'official' ? 'Kiểm tra tác giả' : 'Kiểm tra bản tùy chỉnh' }}</el-button>
          <el-button type="primary" :disabled="working || !!status?.job?.running || !status?.managed || !status?.sources[source.id]?.available || source.id === 'custom' && status.sources.custom?.branch !== branch" @click="apply(source.id)">Cập nhật và chạy lại</el-button>
        </div>
      </article>
    </div>
    <div v-if="status?.job" class="jobStatus" aria-live="polite"><strong>{{ status.job.phase }}</strong><p v-if="status.job.sourceBackup">Bản sao mã nguồn cục bộ: {{ status.job.sourceBackup }}</p><p v-if="status.job.error" role="alert">{{ status.job.error }}</p><p v-if="status.job.running">Có thể đóng bảng này. Tiến trình cập nhật vẫn tiếp tục; server sẽ tạm ngắt kết nối lúc chuyển phiên bản.</p></div>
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
import { onMounted, onScopeDispose, ref } from "vue";
import http from "@/lib/http";
type Source = "official" | "custom";
type Candidate = { available: boolean; version: string; commit: string; branch: string; changes: string[] };
type Status = { supported: boolean; managed: boolean; reason: string; currentCommit: string; localChanges: boolean; branch: string; sources: Record<Source, Candidate | null>; job: { id: string; phase: string; running: boolean; error?: string; sourceBackup?: string } | null };
type Entry = { id: string; type: string; path: string; bytes: number; protected: boolean };
const sources: { id: Source; label: string; repository: string }[] = [{ id: "official", label: "Bản từ tác giả gốc", repository: "HBAI-Ltd/Toonflow-app" }, { id: "custom", label: "Bản ứng dụng tùy chỉnh", repository: "mktminhqpbga-glitch/ToonFlow-App" }];
const status = ref<Status>(); const branch = ref(""); const checking = ref<Source>(); const working = ref(false); const error = ref("");
const listing = ref(false); const entries = ref<Entry[]>(); const selected = ref<Entry>(); const confirmation = ref(""); const deleteVisible = ref(false);
let disposed = false; let timer: ReturnType<typeof setTimeout> | undefined; let waitingId = "";
onScopeDispose(() => { disposed = true; clearTimeout(timer); });
function message(cause: unknown) { return cause instanceof Error ? cause.message : "Không hoàn thành thao tác."; }
async function refresh() {
  try {
    const value = await http<Status>({ method: "GET", url: "/api/appUpdates/status", timeout: 10000 });
    if (disposed) return;
    status.value = value; if (!branch.value) branch.value = value.branch;
    if (waitingId && value.job?.id === waitingId && !value.job.running) { waitingId = ""; if (!value.job.error) window.location.reload(); }
    if (error.value === "Đang chờ server khởi động lại…") error.value = "";
  } catch (cause) { if (!disposed) error.value = status.value?.job?.running ? "Đang chờ server khởi động lại…" : message(cause); }
}
async function poll() { await refresh(); if (!disposed) timer = setTimeout(poll, status.value?.job?.running ? 2000 : 10000); }
onMounted(poll);
async function check(source: Source) { working.value = true; checking.value = source; error.value = ""; try { await http({ method: "POST", url: "/api/appUpdates/check", data: { source, ...(source === "custom" ? { branch: branch.value } : {}) }, timeout: 60000 }); await refresh(); } catch (cause) { error.value = message(cause); } finally { working.value = false; checking.value = undefined; } }
async function apply(source: Source) { const candidate = status.value?.sources[source]; if (!candidate?.available || working.value) return; working.value = true; error.value = ""; try { const job = await http<{ id: string }>({ method: "POST", url: "/api/appUpdates/apply", data: { source, commit: candidate.commit } }); waitingId = job.id; await refresh(); } catch (cause) { error.value = message(cause); } finally { working.value = false; } }
async function listEntries() { listing.value = true; error.value = ""; try { entries.value = await http<Entry[]>({ method: "GET", url: "/api/appUpdates/entries", timeout: 120000 }); } catch (cause) { error.value = message(cause); } finally { listing.value = false; } }
function chooseDelete(entry: Entry) { selected.value = entry; confirmation.value = ""; deleteVisible.value = true; }
async function removeSelected() { if (!selected.value) return; working.value = true; error.value = ""; try { await http({ method: "POST", url: "/api/appUpdates/cleanup", data: { id: selected.value.id, confirmation: confirmation.value }, timeout: 120000 }); deleteVisible.value = false; await listEntries(); } catch (cause) { error.value = message(cause); } finally { working.value = false; } }
function bytes(value: number) { return value < 1048576 ? `${(value / 1024).toFixed(1)} KB` : value < 1073741824 ? `${(value / 1048576).toFixed(1)} MB` : `${(value / 1073741824).toFixed(2)} GB`; }
</script>
<style scoped lang="scss">
.repositoryUpdates { display: grid; gap: 14px; margin: 20px 0; padding: 18px; border: 1px solid var(--el-border-color); border-radius: 12px; header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; } h3,h4,p { margin: 0; } p { margin-block: 10px; line-height: 1.65; overflow-wrap: anywhere; } a { color: var(--el-color-primary); overflow-wrap: anywhere; } label { display: grid; gap: 8px; margin-top: 12px; } input { width: 100%; padding: 8px 10px; color: var(--el-text-color-primary); border: 1px solid var(--el-border-color); border-radius: 6px; background: var(--el-bg-color); } .sourceGrid { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,280px),1fr)); gap: 14px; article { padding: 14px; border: 1px solid var(--el-border-color-light); border-radius: 10px; h4 { margin-bottom: 8px; } } } .sourceActions,.cleanupActions { display: flex; flex-wrap: wrap; gap: 8px; .el-button { margin: 0; height: auto; min-height: 32px; white-space: normal; } } .jobStatus { padding: 12px; background: var(--el-fill-color-light); border-radius: 8px; } .cleanupEntry { display: flex; align-items: center; justify-content: space-between; gap: 12px; border-top: 1px solid var(--el-border-color-light); padding-top: 10px; div { min-width: 0; } } [role="alert"] { color: var(--el-color-danger); } }
.deletePath { overflow-wrap: anywhere; }
</style>
