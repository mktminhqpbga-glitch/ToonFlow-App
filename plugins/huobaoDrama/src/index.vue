<template>
  <section class="huobaoPlugin">
    <header><div><h1>Huobao Drama v5.0.4</h1><p>{{ status?.phase || 'Đang kiểm tra plugin…' }}</p></div><div><button :disabled="busy || status?.installing" @click="act('install')">Cài tài nguyên Huobao</button><button :disabled="busy || !status?.installed" @click="act('start')">Khởi động</button><button :disabled="busy || !status?.running" @click="act('stop')">Dừng</button></div></header>
    <p v-if="error || status?.error" role="alert">{{ error || status?.error }}</p>
    <details><summary>Cài đặt kết nối AI và từng bước</summary><p>Dùng mô hình từ cấu hình Toonflow. Khóa API của nhà cung cấp được giữ trong Toonflow.</p>
      <label v-for="type in ['text', 'image', 'video']" :key="type">{{ type === 'text' ? 'AI viết kịch bản và prompt' : type === 'image' ? 'AI tạo ảnh' : 'AI tạo video' }}<select v-model="settings.selected[type]"><option value="">Chưa chọn</option><option v-for="model in models.filter(item => item.type === type)" :key="model.id" :value="model.id">{{ model.label }}</option></select></label>
      <label>Tài liệu phong cách chung<textarea v-model="settings.style" rows="5" /></label><input type="file" accept=".txt,text/plain" aria-label="Đọc tệp phong cách" @change="readStyle" />
      <label>Bước viết lại prompt<textarea v-model="settings.rewriteInstructions" rows="3" /></label><label>Bước tạo ảnh<textarea v-model="settings.imageInstructions" rows="3" /></label><label>Bước tạo video<textarea v-model="settings.videoInstructions" rows="3" /></label>
      <button :disabled="busy" @click="act('sync', settings)">Lưu và đồng bộ cấu hình</button>
    </details>
    <p v-if="status?.dataDirectory">Dữ liệu được lưu tại: {{ status.dataDirectory }}</p>
    <p v-if="status?.installing" role="status">Lần cài đầu cần tải thư viện và biên dịch Huobao. Bạn có thể chuyển trang; tiến trình cài vẫn tiếp tục.</p>
    <a v-if="status?.running && status.url" :href="status.url" target="_blank" rel="noopener">Mở Huobao trong cửa sổ riêng</a>
    <iframe v-if="status?.running && status.url" ref="frame" :src="`${status.url}/?toonflowOrigin=${encodeURIComponent(parentOrigin)}`" title="Huobao Drama tiếng Việt" allow="clipboard-read; clipboard-write; fullscreen" />
  </section>
</template>
<script setup lang="ts">
import { onMounted, onScopeDispose, reactive, ref } from "vue";
import type { StudioContext } from "@toonflow/node-shared/studioContext";
const props = defineProps<{ pageContext: StudioContext }>();
type Status = { phase: string; error: string; installed: boolean; installing: boolean; running: boolean; url?: string; dataDirectory: string; settings: typeof settings };
const settings = reactive({ style: "", rewriteInstructions: "Đọc đầy đủ tài liệu phong cách và mô tả các đối tượng trước khi viết prompt. Tạo prompt chi tiết, thống nhất cho một tác vụ độc lập.", imageInstructions: "Tạo ảnh trực tiếp theo phong cách và đầy đủ các tham chiếu đã đánh số.", videoInstructions: "Tạo video trực tiếp, giữ nguyên thời lượng, tỷ lệ, độ phân giải và danh tính các nhân vật.", selected: {} as Record<string, string> });
const status = ref<Status>();
const models = ref<{ id: string; label: string; type: string }[]>([]);
const busy = ref(false);
const error = ref("");
const frame = ref<HTMLIFrameElement>();
const parentOrigin = window.location.origin;
let timer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
onScopeDispose(() => { disposed = true; clearTimeout(timer); window.removeEventListener("message", pickForHuobao); });
async function pickForHuobao(event: MessageEvent) {
  const target = frame.value?.contentWindow;
  if (!target || !status.value?.url || event.source !== target || event.origin !== new URL(status.value.url).origin || event.data?.type !== "toonflow:pick-assets" || typeof event.data.id !== "string") return;
  const id = event.data.id;
  try {
    const assets = await props.pageContext.pickAssets(String(event.data.accept || "image/*"));
    const files = await Promise.all(assets.map(async asset => new File([await props.pageContext.files.read(asset.path)], asset.label, { type: asset.mimeType })));
    target?.postMessage({ type: "toonflow:assets-picked", id, files }, event.origin);
  } catch (cause) { target?.postMessage({ type: "toonflow:assets-picked", id, error: cause instanceof Error ? cause.message : "Không chọn được tài nguyên." }, event.origin); }
}
async function refresh() {
  try { const value = await props.pageContext.action("huobaoDrama", "status") as Status; if (!disposed) status.value = value; }
  catch (cause) { if (!disposed) error.value = cause instanceof Error ? cause.message : "Không đọc được trạng thái Huobao."; }
  finally { if (!disposed) timer = setTimeout(refresh, status.value?.installing ? 2500 : 10000); }
}
onMounted(async () => {
  window.addEventListener("message", pickForHuobao);
  await refresh();
  if (status.value?.settings) Object.assign(settings, status.value.settings, { selected: status.value.settings.selected ?? {} });
  const [media, text] = await Promise.all([props.pageContext.ai.getMediaModels(), props.pageContext.ai.getModels()]);
  models.value = [...media, ...text.map(item => ({ ...item, type: "text" }))].map(item => ({ id: `${item.routeId ?? item.modelId}@${item.providerId}`, label: `${item.providerLabel} · ${item.label}`, type: item.type }));
});
async function act(action: string, args: Record<string, unknown> = {}) {
  if (busy.value) return;
  busy.value = true; error.value = "";
  try { const value = await props.pageContext.action("huobaoDrama", action, args) as Status; if (!disposed) status.value = value; }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Không thực hiện được thao tác Huobao."; }
  finally { busy.value = false; }
}
async function readStyle(event: Event) { const input = event.target as HTMLInputElement; const file = input.files?.[0]; if (!file) return; if (file.size > 100000) { error.value = "Tài liệu phong cách tối đa 100 KB."; return; } settings.style = await file.text(); input.value = ""; }
</script>
<style scoped lang="scss">
.huobaoPlugin { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; header { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; h1 { margin: 0; } } button, select, textarea { font: inherit; padding: 8px 12px; border: 1px solid var(--el-border-color); border-radius: 8px; background: var(--el-bg-color-overlay); color: var(--el-text-color-primary); } button { margin: 4px; cursor: pointer; } button:disabled { opacity: .5; } details { padding: 12px; border: 1px solid var(--el-border-color); border-radius: 10px; label { display: grid; gap: 6px; margin: 10px 0; } summary { cursor: pointer; } } iframe { width: 100%; min-height: 650px; flex: 1; border: 1px solid var(--el-border-color); border-radius: 12px; } [role="alert"] { color: var(--el-color-danger); } p { margin: 0; } }
</style>
