<template>
  <section class="huobaoPlugin">
    <header><div><h1>Huobao Drama <small>v5.0.4</small></h1><p>{{ status?.installing ? 'Đang cài Huobao…' : status?.starting ? 'Đang mở Huobao…' : status?.phase || 'Đang kiểm tra plugin…' }} · Tích hợp trong MacFlow</p></div><div><button :disabled="busy || status?.starting || status?.installing" @click="act('open')">{{ status?.installing || status?.starting ? 'Đang chuẩn bị…' : status?.running ? 'Đang chạy' : 'Mở Huobao' }}</button><button :disabled="busy || (!status?.running && !status?.starting && !status?.installing)" @click="act('stop')">Dừng</button></div></header>
    <p v-if="error || status?.error" role="alert">{{ error || status?.error }}</p>
    <p v-if="statusError" role="alert">{{ statusError }}</p>
    <details><summary>Cài đặt kết nối AI và từng bước</summary><p>Dùng mô hình từ cấu hình Toonflow. Khóa API của nhà cung cấp được giữ trong Toonflow.</p>
      <button :disabled="busy || modelsLoading" @click="loadModels(true)">{{ modelsLoading ? 'Đang tải mô hình…' : 'Làm mới mô hình AI' }}</button>
      <p v-if="modelsError" role="alert">{{ modelsError }}</p>
      <label v-for="type in ['text', 'image', 'video']" :key="type">{{ type === 'text' ? 'AI viết kịch bản và prompt' : type === 'image' ? 'AI tạo ảnh' : 'AI tạo video' }}<select v-model="settings.selected[type]" :disabled="busy || modelsLoading"><option value="">Chưa chọn</option><option v-for="model in models.filter(item => item.type === type)" :key="model.id" :value="model.id">{{ model.label }}</option></select></label>
      <label>Kho phong cách dùng chung</label><stylePicker v-model="settings.styleId" v-model:localText="settings.style" :context="pageContext" plugin="huobaoDrama" :disabled="busy" @saved="act('syncStyles')" />
      <label>Bước viết lại prompt<textarea v-model="settings.rewriteInstructions" rows="3" /></label><label>Bước tạo ảnh<textarea v-model="settings.imageInstructions" rows="3" /></label><label>Bước tạo video<textarea v-model="settings.videoInstructions" rows="3" /></label>
      <button :disabled="busy" @click="act('sync', settings)">Lưu và đồng bộ cấu hình</button>
    </details>
    <p class="sharedInfo">AI dùng cấu hình MacFlow · Chọn ảnh, video từ kho tài nguyên chung. Sản phẩm Huobao được lưu trong cùng kho.</p>
    <details v-if="status?.dataDirectory"><summary>Vị trí dữ liệu</summary><p>Dự án và cấu hình Huobao: {{ status.dataDirectory }}</p><p>Tài nguyên trong kho MacFlow: {{ status.sharedLibrary }}</p></details>
    <p v-if="status?.installing" role="status">Lần cài đầu cần tải thư viện và biên dịch Huobao. Bạn có thể chuyển trang; tiến trình cài vẫn tiếp tục.</p>
    <iframe v-if="status?.running && status.url" :key="status.url + frameRevision" ref="frame" :src="`${status.url}?toonflowOrigin=${encodeURIComponent(parentOrigin)}`" title="Huobao Drama tiếng Việt" allow="clipboard-read; clipboard-write; fullscreen" referrerpolicy="same-origin" @error="error = 'Không tải được giao diện Huobao. Hãy chọn Mở Huobao để kết nối lại.'" />
    <div v-else class="loadingPanel" role="status">{{ status?.starting || status?.installing ? 'Đang chuẩn bị Huobao trong MacFlow…' : 'Huobao đã dừng. Chọn Mở Huobao để tiếp tục.' }}</div>
  </section>
</template>
<script setup lang="ts">
import { onMounted, onScopeDispose, reactive, ref } from "vue";
import { subscribeNodeModels } from "@toonflow/nodes-scaffold/nodeAi";
import type { StudioContext } from "@toonflow/node-shared/studioContext";
import stylePicker from "@toonflow/node-shared/stylePicker";
import { describeStudioError } from "@toonflow/node-shared/studioRequests";
const props = defineProps<{ pageContext: StudioContext }>();
type Status = { phase: string; error: string; installed: boolean; installing: boolean; starting: boolean; running: boolean; url?: string; dataDirectory: string; sharedLibrary?: string; settings: typeof settings };
const settings = reactive({ style: "", styleId: "", rewriteInstructions: "Đọc đầy đủ tài liệu phong cách và mô tả các đối tượng trước khi viết prompt. Tạo prompt chi tiết, thống nhất cho một tác vụ độc lập.", imageInstructions: "Tạo ảnh trực tiếp theo phong cách và đầy đủ các tham chiếu đã đánh số.", videoInstructions: "Tạo video trực tiếp, giữ nguyên thời lượng, tỷ lệ, độ phân giải và danh tính các nhân vật.", selected: {} as Record<string, string> });
const status = ref<Status>();
const models = ref<{ id: string; label: string; type: string }[]>([]);
const modelsLoading = ref(false);
const modelsError = ref("");
const statusError = ref("");
const busy = ref(false);
const error = ref("");
const frame = ref<HTMLIFrameElement>();
const frameRevision = ref(0);
const parentOrigin = window.location.origin;
let timer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
let statusVersion = 0;
let modelVersion = 0;
const lifetime = new AbortController();
const unsubscribeModels = subscribeNodeModels(() => { if (!disposed) void loadModels(); });
function refreshModelsOnFocus() { if (!disposed) void loadModels(true); }
onScopeDispose(() => { disposed = true; lifetime.abort(); clearTimeout(timer); unsubscribeModels(); window.removeEventListener("focus", refreshModelsOnFocus); window.removeEventListener("message", pickForHuobao); });
async function pickForHuobao(event: MessageEvent) {
  const target = frame.value?.contentWindow;
  if (!target || !status.value?.url || event.source !== target || event.origin !== new URL(status.value.url, parentOrigin).origin) return;
  if (event.data?.type === "toonflow:open-settings" && ["languageModel", "mediaModel"].includes(event.data.panel)) { props.pageContext.openSettings?.(event.data.panel); return; }
  if (event.data?.type !== "toonflow:pick-assets" || typeof event.data.id !== "string") return;
  const id = event.data.id;
  try {
    const assets = await props.pageContext.pickAssets(String(event.data.accept || "image/*"));
    const files = await Promise.all(assets.map(async asset => new File([await props.pageContext.files.read(asset.path)], asset.label, { type: asset.mimeType })));
    target?.postMessage({ type: "toonflow:assets-picked", id, files }, event.origin);
  } catch (cause) { target?.postMessage({ type: "toonflow:assets-picked", id, error: cause instanceof Error ? cause.message : "Không chọn được tài nguyên." }, event.origin); }
}
async function refresh() {
  if (disposed || busy.value) return;
  const version = ++statusVersion;
  try { const value = await props.pageContext.action("huobaoDrama", "status") as Status; if (!disposed && version === statusVersion) { status.value = value; statusError.value = ""; } }
  catch (cause) { if (!disposed && version === statusVersion) statusError.value = cause instanceof Error ? cause.message : "Không đọc được trạng thái Huobao."; }
  finally { if (!disposed && version === statusVersion) { clearTimeout(timer); timer = setTimeout(refresh, status.value?.installing || status.value?.starting ? 2500 : 10000); } }
}
async function loadModels(fresh = false) {
  if (disposed) return;
  const version = ++modelVersion;
  modelsLoading.value = true;
  const results = await Promise.allSettled([props.pageContext.ai.getMediaModels(lifetime.signal, fresh), props.pageContext.ai.getModels(lifetime.signal, fresh)]);
  if (disposed || version !== modelVersion) return;
  const [media, text] = results;
  models.value = [
    ...(media.status === "fulfilled" ? media.value.map(item => ({ id: `${item.routeId ?? item.modelId}@${item.providerId}`, label: `${item.providerLabel} · ${item.label}`, type: item.type })) : models.value.filter(item => item.type !== "text")),
    ...(text.status === "fulfilled" ? text.value.map(item => ({ id: `${item.routeId ?? item.modelId}@${item.providerId}`, label: `${item.providerLabel} · ${item.label}`, type: "text" })) : models.value.filter(item => item.type === "text")),
  ];
  const failures: string[] = [];
  results.forEach((result, index) => {
    if (result.status === "rejected") failures.push(`${index === 1 ? "AI văn bản" : "AI ảnh/video"}: ${describeStudioError(result.reason instanceof Error ? result.reason.message : undefined, result.reason?.status)}`);
  });
  modelsError.value = failures.join("\n");
  modelsLoading.value = false;
}
onMounted(async () => {
  window.addEventListener("message", pickForHuobao);
  window.addEventListener("focus", refreshModelsOnFocus);
  const version = statusVersion;
  await refresh();
  if (disposed) return;
  if (status.value?.settings) Object.assign(settings, status.value.settings, { selected: status.value.settings.selected ?? {} });
  void loadModels();
  if (status.value && statusVersion === version + 1) await act('open');
});
async function act(action: string, args: Record<string, unknown> = {}) {
  if (disposed || busy.value) return;
  ++statusVersion;
  clearTimeout(timer);
  busy.value = true; error.value = "";
  try { const value = await props.pageContext.action("huobaoDrama", action, args) as Status; if (!disposed) { status.value = value; statusError.value = ""; if (action === 'sync' || action === 'open') frameRevision.value++; } }
  catch (cause) { if (!disposed) error.value = cause instanceof Error ? cause.message : "Không thực hiện được thao tác Huobao."; }
  finally { busy.value = false; if (!disposed) { clearTimeout(timer); timer = setTimeout(refresh, status.value?.starting || status.value?.installing ? 2500 : 10000); } }
}
</script>
<style scoped lang="scss">
.huobaoPlugin { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 12px; header { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; h1 { margin: 0; } } button, select, textarea { font: inherit; padding: 8px 12px; border: 1px solid var(--el-border-color); border-radius: 8px; background: var(--el-bg-color-overlay); color: var(--el-text-color-primary); } button { margin: 4px; cursor: pointer; } button:disabled { opacity: .5; } details { padding: 12px; border: 1px solid var(--el-border-color); border-radius: 10px; label { display: grid; gap: 6px; margin: 10px 0; } summary { cursor: pointer; } } iframe { width: 100%; min-height: 650px; flex: 1; border: 1px solid var(--el-border-color); border-radius: 12px; } [role="alert"] { color: var(--el-color-danger); } p { margin: 0; } }
.huobaoPlugin { small { font-size: .55em; color: var(--el-text-color-secondary); } .sharedInfo { color: var(--el-text-color-secondary); font-size: 13px; } .loadingPanel { display: grid; place-content: center; min-height: 420px; border: 1px solid var(--el-border-color); border-radius: 12px; } details p { overflow-wrap: anywhere; margin-top: 8px; } }
</style>
