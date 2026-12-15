<template>
  <section class="huobaoPlugin" :class="{ expanded }">
    <header class="compactToolbar">
      <div class="pluginIdentity"><strong>Huobao Drama</strong><small>v5.0.4</small><span class="statusText" role="status">{{ status?.phase || 'Đang kiểm tra plugin…' }}</span></div>
      <div class="toolbarActions">
        <button v-if="!status?.running" :disabled="busy || status?.starting || status?.installing" @click="act('open')">{{ status?.installing || status?.starting ? 'Đang chuẩn bị…' : 'Mở Huobao' }}</button>
        <button aria-haspopup="dialog" @click="settingsVisible = true">Cài đặt tích hợp</button>
        <button :aria-pressed="expanded" :title="expanded ? 'Hiện lại menu và bộ chọn dự án Toonflow' : 'Mở Huobao phủ toàn bộ vùng ứng dụng'" @click="expanded = !expanded">{{ expanded ? 'Thu về Toonflow' : 'Toàn màn hình' }}</button>
      </div>
    </header>
    <p v-if="error || status?.error" class="errorMessage" role="alert">{{ error || status?.error }}</p>
    <p v-if="statusError" class="errorMessage" role="alert">{{ statusError }}</p>
    <iframe v-if="frameUrl" :key="frameRevision" ref="frame" :src="frameUrl" title="Huobao Drama tiếng Việt" allow="clipboard-read; clipboard-write; fullscreen" referrerpolicy="same-origin" @error="error = 'Không tải được giao diện Huobao. Hãy chọn Mở Huobao để kết nối lại.'" />
    <div v-else class="loadingPanel" role="status"><p>{{ !status || status.starting || status.installing || busy ? 'Đang chuẩn bị Huobao trong MacFlow…' : 'Huobao đã dừng. Chọn Mở Huobao để tiếp tục.' }}</p><p v-if="status?.installing">Lần cài đầu cần tải thư viện và biên dịch Huobao. Bạn có thể chuyển trang; tiến trình cài vẫn tiếp tục.</p></div>
  </section>
  <el-drawer v-model="settingsVisible" title="Cài đặt tích hợp Huobao" size="min(460px, 100vw)" appendToBody>
    <div class="huobaoSettings">
      <p class="sharedInfo">Dùng AI và kho tài nguyên chung của Toonflow. Sản phẩm Huobao được lưu trong cùng kho.</p>
      <h3>Kết nối AI và các bước</h3>
      <button :disabled="busy || modelsLoading" @click="loadModels(true)">{{ modelsLoading ? 'Đang tải mô hình…' : 'Làm mới mô hình AI' }}</button>
      <p v-if="modelsError" role="alert">{{ modelsError }}</p>
      <label v-for="type in ['text', 'image', 'video']" :key="type">{{ type === 'text' ? 'AI viết kịch bản và prompt' : type === 'image' ? 'AI tạo ảnh' : 'AI tạo video' }}<select v-model="settings.selected[type]" :disabled="busy || modelsLoading"><option value="">Chưa chọn</option><option v-for="model in models.filter(item => item.type === type)" :key="model.id" :value="model.id">{{ model.label }}</option></select></label>
      <label>Kho phong cách dùng chung</label><stylePicker v-model="settings.styleId" v-model:localText="settings.style" :context="pageContext" plugin="huobaoDrama" :disabled="busy" @saved="act('syncStyles')" />
      <label>Bước viết lại prompt<textarea v-model="settings.rewriteInstructions" rows="3" /></label><label>Bước tạo ảnh<textarea v-model="settings.imageInstructions" rows="3" /></label><label>Bước tạo video<textarea v-model="settings.videoInstructions" rows="3" /></label>
      <button :disabled="busy" @click="act('sync', settings)">Lưu và đồng bộ cấu hình</button>
      <details v-if="status?.dataDirectory"><summary>Vị trí dữ liệu</summary><p>Dự án và cấu hình Huobao: {{ status.dataDirectory }}</p><p>Tài nguyên trong kho Toonflow: {{ status.sharedLibrary }}</p></details>
      <div class="serviceControls"><button :disabled="busy || (!status?.running && !status?.starting && !status?.installing)" @click="act('stop')">Dừng Huobao</button><small>Dừng dịch vụ sẽ đóng giao diện Huobao đang mở.</small></div>
    </div>
  </el-drawer>
</template>
<script setup lang="ts">
import { onMounted, onScopeDispose, reactive, ref } from "vue";
import { ElDrawer } from "element-plus";
import { subscribeNodeModels } from "@toonflow/nodes-scaffold/nodeAi";
import type { StudioContext } from "@toonflow/node-shared/studioContext";
import stylePicker from "@toonflow/node-shared/stylePicker";
import { describeStudioError } from "@toonflow/node-shared/studioRequests";
const props = defineProps<{ pageContext: StudioContext }>();
const expanded = ref(true);
const settingsVisible = ref(false);
type Status = { enabled?: boolean; sessionId?: string; phase: string; error: string; installed: boolean; installing: boolean; starting: boolean; running: boolean; url?: string; dataDirectory: string; sharedLibrary?: string; settings: typeof settings };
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
const frameUrl = ref("");
let frameSessionId = "";
const parentOrigin = window.location.origin;
let timer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
let statusVersion = 0;
let modelVersion = 0;
const lifetime = new AbortController();
const unsubscribeModels = subscribeNodeModels(() => { if (!disposed) void loadModels(); });
function refreshOnResume() {
  if (disposed || document.visibilityState === "hidden") return;
  void refresh();
  if (settingsVisible.value) void loadModels();
}
onScopeDispose(() => { disposed = true; lifetime.abort(); clearTimeout(timer); unsubscribeModels(); window.removeEventListener("focus", refreshOnResume); window.removeEventListener("online", refreshOnResume); document.removeEventListener("visibilitychange", refreshOnResume); window.removeEventListener("message", pickForHuobao); });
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
function applyStatus(value: Status) {
  if (value.running && value.url) {
    if (!frameUrl.value) frameUrl.value = `${value.url}?toonflowOrigin=${encodeURIComponent(parentOrigin)}`;
    else if (value.sessionId && frameSessionId && value.sessionId !== frameSessionId) {
      // Reload only after an actual service restart, retaining the current page.
      try {
        const current = new URL(frame.value?.contentWindow?.location.href || frameUrl.value, parentOrigin);
        if (current.origin === parentOrigin && current.pathname.startsWith(value.url)) frameUrl.value = current.href;
      } catch {}
      frameRevision.value++;
    }
    frameSessionId = value.sessionId || frameSessionId;
  }
  if (value.enabled === false && !value.running && !value.starting) { frameUrl.value = ""; frameSessionId = ""; }
  status.value = value;
}
async function refresh() {
  if (disposed || busy.value) return;
  const version = ++statusVersion;
  try { const value = await props.pageContext.action("huobaoDrama", "status") as Status; if (!disposed && version === statusVersion) { applyStatus(value); statusError.value = ""; if (value.enabled === undefined && !value.running && !value.starting && !value.installing) void act("open"); } }
  catch (cause) { if (!disposed && version === statusVersion) statusError.value = cause instanceof Error ? cause.message : "Không đọc được trạng thái Huobao."; }
  finally { if (!disposed && version === statusVersion) { clearTimeout(timer); timer = setTimeout(refresh, status.value?.installing ? 2500 : status.value?.starting ? 1000 : 10000); } }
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
  window.addEventListener("focus", refreshOnResume);
  window.addEventListener("online", refreshOnResume);
  document.addEventListener("visibilitychange", refreshOnResume);
  void loadModels();
  await act("open");
  if (!disposed && status.value?.settings) Object.assign(settings, status.value.settings, { selected: status.value.settings.selected ?? {} });
});
async function act(action: string, args: Record<string, unknown> = {}) {
  if (disposed || busy.value) return;
  ++statusVersion;
  clearTimeout(timer);
  busy.value = true; error.value = "";
  try { const value = await props.pageContext.action("huobaoDrama", action, args) as Status; if (!disposed) { applyStatus(value); statusError.value = ""; if (action === "stop") { frameUrl.value = ""; frameSessionId = ""; } } }
  catch (cause) { if (!disposed) error.value = cause instanceof Error ? cause.message : "Không thực hiện được thao tác Huobao."; }
  finally { busy.value = false; if (!disposed) { clearTimeout(timer); timer = setTimeout(refresh, status.value?.installing ? 2500 : status.value?.starting ? 1000 : 10000); } }
}
</script>
<style scoped lang="scss">
.huobaoPlugin {
  flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden;
  background: var(--el-bg-color); color: var(--el-text-color-primary);
  &.expanded { position: fixed; inset: 0; z-index: 1000; height: 100vh; height: 100dvh; }
  .compactToolbar {
    display: flex; flex-shrink: 0; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;
    padding: 6px 12px; border-bottom: 1px solid var(--el-border-color-lighter); background: var(--el-bg-color-overlay);
    .pluginIdentity { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; min-width: 0; strong { font-size: 14px; } small, .statusText { font-size: 12px; color: var(--el-text-color-secondary); } }
    .toolbarActions { display: flex; flex-wrap: wrap; gap: 6px; button { font: inherit; font-size: 12px; padding: 6px 10px; border: 1px solid var(--el-border-color); border-radius: 7px; background: var(--el-bg-color-overlay); color: inherit; cursor: pointer; &:disabled { opacity: .5; cursor: default; } } }
  }
  iframe { display: block; width: 100%; height: 0; min-height: 0; flex: 1; border: 0; background: var(--el-bg-color); }
  .errorMessage { flex-shrink: 0; max-height: 96px; margin: 0; padding: 8px 12px; overflow: auto; overflow-wrap: anywhere; color: var(--el-color-danger); }
  .loadingPanel { flex: 1; min-height: 0; display: grid; align-content: center; justify-items: center; gap: 12px; padding: 24px; overflow: auto; text-align: center; p { margin: 0; } }
}
.huobaoSettings {
  display: flex; flex-direction: column; gap: 12px; min-width: 0; max-width: 100%;
  h3 { margin: 8px 0 0; font-size: 15px; }
  p { margin: 0; line-height: 1.6; overflow-wrap: anywhere; }
  .sharedInfo, small { color: var(--el-text-color-secondary); font-size: 12px; }
  label { display: grid; gap: 6px; font-size: 13px; min-width: 0; }
  button, select, textarea { font: inherit; padding: 8px 12px; border: 1px solid var(--el-border-color); border-radius: 8px; background: var(--el-bg-color-overlay); color: var(--el-text-color-primary); box-sizing: border-box; min-width: 0; max-width: 100%; }
  select, textarea { width: 100%; }
  textarea { resize: vertical; min-height: 76px; }
  button { cursor: pointer; &:disabled { opacity: .5; cursor: default; } }
  details { padding-top: 12px; border-top: 1px solid var(--el-border-color-lighter); summary { cursor: pointer; } p { margin-top: 8px; } }
  .serviceControls { display: grid; gap: 8px; padding-top: 12px; border-top: 1px solid var(--el-border-color-lighter); }
  [role="alert"] { color: var(--el-color-danger); }
}
@media (max-width: 600px) { .huobaoPlugin .compactToolbar .pluginIdentity .statusText { display: none; } }
</style>
