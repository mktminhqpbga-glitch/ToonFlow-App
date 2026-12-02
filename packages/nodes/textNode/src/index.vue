<template>
  <nodeSkeleton
    v-bind="nodeProps"
    v-model:bottomVisible="node.selected"
    :topVisible="node.selected"
    topWidth="max-content"
    :downloadUrl="downloadUrl"
    :downloadName="`${(nodeProps.label || 'Văn bản').replace(/\.md$/i, '')}.md`"
    dockBottom
    :bottomWidth="660"
    @fullscreen="fullscreen = true; editing = true">
    <div class="textContent" :class="{ empty: !outputs.text.value.trim(), resized }">
      <el-alert v-if="documentState.error" :title="documentState.error" type="error" :closable="false" showIcon>
        <el-button text size="small" :disabled="generating || textReloading" @click="editing = true">Xem và sao chép nội dung hiện tại</el-button>
        <el-button text size="small" :disabled="generating" :loading="textReloading" @click="reloadText">Đọc lại từ đĩa</el-button>
      </el-alert>
      <el-alert v-if="generationIssue" :title="generationIssue" type="warning" :closable="false" showIcon />
      <el-alert v-if="recovery" :title="recoveryLabel" type="info" :closable="false" showIcon>
        <el-button text size="small" :disabled="generating || recoveryBusy" @click="refreshRecovery">Kiểm tra trạng thái</el-button>
        <el-button v-if="recovery.state === 'completed'" text size="small" :disabled="generating || recoveryBusy" @click="recoveryDialog = true">Xem kết quả</el-button>
        <el-button v-if="recovery.state === 'completed'" text size="small" :disabled="generating || recoveryBusy || !textReady" @click="applyRecovery">Lưu kết quả</el-button>
        <el-button v-if="recovery.state !== 'pending'" text size="small" :disabled="generating || recoveryBusy" @click="dismissRecovery">Đóng biên nhận</el-button>
      </el-alert>
      <el-button v-else-if="!recoveryReady && textReady" text size="small" :loading="recoveryBusy" @click="refreshRecovery">Kiểm tra biên nhận văn bản</el-button>
      <p v-if="generating" role="status">Đang nhận văn bản mới ({{ receivedChars }} ký tự). Nội dung cũ vẫn được giữ.</p>
      <div v-if="outputs.text.value.trim() && previewReady" class="textPreview nopan nowheel" aria-label="Nội dung văn bản">
        <markdownPreview :modelValue="outputs.text.value" :files="textReady ? textFiles : undefined" :path="textPath" :active="previewReady" />
      </div>
      <div class="textActions nodrag nopan">
        <el-button v-if="outputs.text.value.trim()" text @click.stop="reading = true; editing = true">Đọc toàn bộ</el-button>
        <el-button v-if="recoveryReady" text :disabled="generating || !textReady" @click.stop="openHistory">Lịch sử AI</el-button>
        <el-button :icon="IconEdit" :disabled="generating || !textReady" text @dblclick.stop @click.stop="editing = true">Chỉnh sửa</el-button>
      </div>
    </div>
    <template #bottom>
      <el-card class="promptCard" shadow="never" :bodyStyle="{ padding: '14px 16px 12px' }">
        <div class="promptHeader" v-if="refList.length">
          <referenceItem
            v-model="refList"
            @preview="setReferencePreview"
            @remove="removeReference" />
        </div>
        <promptInput v-model="promptModel" v-model:text="prompt" :references="referenceMentions" />
        <div class="promptFooter">
          <chromeModelSelect
            :modelValue="model"
            :chromeTabId="data.chromeTabId"
            :models="models"
            outputKind="text"
            :loading="modelsLoading"
            :disabled="generating"
            placeholder="Chọn mô hình"
            ariaLabel="Mô hình tạo nội dung"
            noDataText="Hãy thêm mô hình trong Cài đặt"
            @update:modelValue="model = $event; data.chromeTabId = undefined"
            @update:chromeTabId="data.chromeTabId = $event"
            @open="loadModels()" />
          <div class="promptActions">
            <el-button class="sendButton" :icon="IconArrowUp" :loading="generating" :disabled="!prompt.trim() || !selectedModel || generating || !textReady || !!recovery || (selectedModel.providerId === 'mac2ApiText' && !recoveryReady)" title="Tạo nội dung" aria-label="Tạo nội dung" @click="generateText" />
          </div>
        </div>
      </el-card>
    </template>
  </nodeSkeleton>
  <el-dialog v-model="editing" :title="reading ? (nodeProps.label || 'Văn bản') : 'Chỉnh sửa văn bản'" width="min(860px, calc(100vw - 32px))"
    :fullscreen="fullscreen" alignCenter appendToBody @closed="fullscreen = false; reading = false">
    <div v-if="reading" class="readFull">
      <markdownPreview :modelValue="outputs.text.value" :files="textReady ? textFiles : undefined" :path="textPath" :active="editing" />
    </div>
    <div v-else class="textEditor" :class="{ fullscreen }">
      <markdownEditor v-model="outputs.text.value" :files="textReady ? textFiles : undefined" :path="textPath" :active="editing" :disabled="generating || textReloading" :readonly="!!documentState.error" ariaLabel="Chỉnh sửa nội dung văn bản" />
    </div>
  </el-dialog>
  <el-dialog v-model="recoveryDialog" title="Kết quả văn bản đã phục hồi" width="min(860px, calc(100vw - 32px))" appendToBody>
    <pre style="white-space: pre-wrap; overflow-wrap: anywhere; max-height: 65vh; overflow: auto; user-select: text">{{ historyResult ?? recovery?.text }}</pre>
  </el-dialog>
  <el-dialog v-model="historyDialog" title="Lịch sử AI văn bản · 20 yêu cầu gần nhất" width="min(680px, calc(100vw - 32px))" appendToBody>
    <p v-if="historyBusy" role="status">Đang đọc lịch sử…</p>
    <p v-else-if="!history.length">Chưa có lịch sử mac2API cho node này.</p>
    <div v-for="item in history" :key="item.requestId" class="historyRow">
      <div><strong>{{ item.model }}</strong><p>{{ new Date(item.startedAt).toLocaleString('vi-VN') }} · {{ recoveryStateLabel(item.state) }}</p></div>
      <el-button v-if="item.state === 'completed'" text :disabled="historyBusy" @click="viewHistory(item)">Xem kết quả</el-button>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from "vue";
import { ElAlert, ElButton, ElCard, ElDialog, ElMessage, ElMessageBox } from "element-plus";
import { IconEdit, IconFileText, IconArrowUp } from "@tabler/icons-vue";
import { createNodeRequestId, getNodeModelIdentity, getNodeModelKey, nodeSkeleton, nodeTools, useNode, useNodeModelSelection, z, type NodeAiModel, type NodeHandle } from "@toonflow/nodes-scaffold/runtime";
import { requireChromeTab } from "@toonflow/node-shared/chromeTabs";
import chromeModelSelect from "@toonflow/node-shared/chromeModelSelect";
import { useNodeReferences } from "@toonflow/node-shared/useNodeReferences";
import markdownEditor from "./markdownEditor.vue";
import markdownPreview from "./markdownPreview.vue";
import referenceItem from "@toonflow/node-shared/referenceItem";
import promptInput from "@toonflow/node-shared/promptInput";
import { useNodeDocumentState, type NodeDocumentContext } from "@toonflow/nodes-scaffold/nodeDocument";

type PromptModel = NonNullable<InstanceType<typeof promptInput>["$props"]["modelValue"]>;

defineOptions({
  inheritAttrs: false,
  icon: IconFileText,
  handles: [
    { id: "in", type: "target", dataType: ["VIDEO", "IMAGE", "STRING", "FILE"], label: "Đầu vào video, ảnh, văn bản, tệp" },
    { id: "text", type: "source", dataType: "STRING", label: "Đầu ra văn bản" },
  ] satisfies NodeHandle[],
});
const { node, nodeProps, outputs, ai, files, nodeEvent, previewReady } = useNode({
  label: "Văn bản",
  onModelsChanged: () => void loadModels(),
  outputs: { text: { dataType: "STRING", value: "" } },
});
const { refList, referenceMentions, setReferencePreview, removeReference } = useNodeReferences();
const editing = ref(false);
const reading = ref(false);
const fullscreen = ref(false);
const downloadUrl = ref("");
const documentContext = inject<NodeDocumentContext | undefined>("nodeDocument", undefined);
const resized = computed(() => !documentContext?.targets.has(node.id) && typeof node.style === "object" && !!node.style.height);
watch([() => outputs.value.text.value, () => node.selected || !!documentContext?.targets.has(node.id)], ([text, visible], _previous, onCleanup) => {
  downloadUrl.value = "";
  if (!visible || !text.trim()) return;
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  downloadUrl.value = url;
  onCleanup(() => URL.revokeObjectURL(url));
}, { immediate: true });
const data = computed(() => node.data as typeof node.data & { prompt?: string; promptModel?: PromptModel; model?: string; textPath?: string; textSnapshot?: string; chromeTabId?: number });
const prompt = computed({ get: () => data.value.prompt ?? "", set: (value: string) => { data.value.prompt = value; } });
const model = computed({ get: () => data.value.model ?? "", set: (value: string) => { data.value.model = value; } });
const models = ref<NodeAiModel[]>([]);
const modelsLoading = ref(false);
const generating = ref(false);
const generationIssue = ref("");
const receivedChars = ref(0);
type Recovery = { requestId: string; model: string; revision: string; state: "pending" | "unknown" | "notSubmitted" | "completed" | "completedWithoutResult"; text?: string };
const recovery = ref<Recovery | null>(null);
const recoveryBusy = ref(false);
const recoveryReady = ref(false);
const recoveryDialog = ref(false);
const historyDialog = ref(false);
const historyBusy = ref(false);
const historyResult = ref<string>();
type HistoryItem = Omit<Recovery, "revision" | "text"> & { startedAt: number; endedAt?: number };
const history = ref<HistoryItem[]>([]);
watch(recoveryDialog, opened => { if (!opened) historyResult.value = undefined; });
function recoveryStateLabel(state: Recovery["state"]) {
  return { pending: "AI đang xử lý", unknown: "Chưa xác định kết quả — không tự gửi lại", notSubmitted: "Chưa gửi yêu cầu", completed: "Có kết quả đã lưu, có thể phục hồi", completedWithoutResult: "Đã hoàn tất nhưng không có nội dung phục hồi" }[state];
}
const recoveryLabel = computed(() => {
  const item = recovery.value;
  if (!item) return "";
  return `${item.model}: ${recoveryStateLabel(item.state)}`;
});
const selectedModel = useNodeModelSelection(models, model);
const textReady = ref(false);
const textReloading = ref(false);
const textPath = `assets/${node.id}/content.md`;
let textFiles: ReturnType<typeof files.getWorkspaceFiles>;
let textLoading: Promise<void> | undefined;
let textSaving = Promise.resolve();
let textSnapshot: Awaited<ReturnType<typeof textFiles.readTextSnapshot>> | undefined;
let textRevision = 0;
const documentState = useNodeDocumentState();
function saveText(value: string) {
  const revision = ++textRevision;
  documentState.dirty = true;
  textSaving = textSaving.catch(() => {}).then(async () => {
    if (!textSnapshot) throw new Error("Văn bản chưa được tải, không thể lưu");
    textSnapshot.revision = await textFiles.writeTextSnapshot(textPath, value, textSnapshot);
    textSnapshot.text = value;
    if (revision === textRevision && outputs.value.text.value === value) {
      documentState.dirty = false;
      documentState.error = "";
    }
  }).catch(error => {
    documentState.error = (error as { response?: { data?: { message?: string } } })?.response?.data?.message
      || (error instanceof Error ? error.message : "Lưu văn bản thất bại");
    throw error;
  });
  return textSaving;
}
nodeEvent.on("save", async (reason) => {
  await textLoading;
  if (!textReady.value) throw new Error("Văn bản chưa được tải, không thể lưu");
  if (reason === "reload" && generating.value) throw new Error("Đang tạo văn bản, hãy hoàn tất trước khi làm mới node");
  // Generation is staged separately; never save an incomplete streamed response.
  let pending: Promise<void>;
  do {
    pending = textSaving;
    try { await pending; }
    catch { await saveText(outputs.value.text.value); }
  } while (pending !== textSaving);
  if (reason === "reload" && generating.value) throw new Error("Đang tạo văn bản, hãy hoàn tất trước khi làm mới node");
});
onMounted(() => { textLoading = loadText(); void textLoading.then(() => { if (textReady.value) return refreshRecovery(); }); });
async function loadText(fromDisk = false) {
  textReloading.value = true;
  textReady.value = false;
  try {
    if (!node.id || /[\\/]/.test(node.id) || node.id === "." || node.id === "..") throw new Error("ID của node không thể dùng làm tên thư mục");
    if (data.value.textPath !== undefined && data.value.textPath !== textPath) throw new Error("Đường dẫn tệp văn bản không hợp lệ");
    textFiles = files.getWorkspaceFiles();
    if (data.value.textPath || fromDisk) textSnapshot = await textFiles.readTextSnapshot(textPath);
    const value = fromDisk ? textSnapshot!.text : data.value.textSnapshot !== undefined ? data.value.textSnapshot : textSnapshot?.text ?? outputs.value.text.value;
    if (typeof value !== "string") throw new Error("Nội dung văn bản không hợp lệ");
    if (!data.value.textPath && !fromDisk) {
      for (const directory of ["assets", `assets/${node.id}`]) {
        await textFiles.mkdir(directory).catch((error: { response?: { data?: { data?: { code?: string } } } }) => {
          if (error.response?.data?.data?.code !== "EEXIST") throw error;
        });
      }
      await textFiles.write(textPath, value, true).catch((error: { response?: { data?: { data?: { code?: string } } } }) => {
        if (error.response?.data?.data?.code !== "EEXIST") throw error;
      });
      textSnapshot = await textFiles.readTextSnapshot(textPath);
      if (textSnapshot.text !== value) throw new Error("Tệp văn bản đã bị trình chỉnh sửa khác thay đổi, hãy tải lại node");
    } else if (textSnapshot && textSnapshot.text !== value) {
      textSnapshot.revision = await textFiles.writeTextSnapshot(textPath, value, textSnapshot);
      textSnapshot.text = value;
    }
    outputs.value.text.value = value;
    data.value.textPath = textPath;
    delete data.value.textSnapshot;
    // ACT: 成功落盘后才排除内联正文；迁移失败时画布仍保留原内容。
    if (!Object.hasOwn(outputs.value, "toJSON")) Object.defineProperty(outputs.value, "toJSON", { value: () => ({}) });
    textSaving = Promise.resolve();
    textReady.value = true;
    documentState.dirty = false;
    documentState.error = "";
  } catch (error) {
    documentState.error = (error as { response?: { data?: { message?: string } } })?.response?.data?.message
      || (error instanceof Error ? error.message : "Không tải được văn bản");
    ElMessage.error(documentState.error);
  } finally { textReloading.value = false; }
}

async function reloadText() {
  if (generating.value || textReloading.value) return;
  const confirmed = await ElMessageBox.confirm("Đọc lại từ đĩa sẽ thay nội dung hiện tại. Mọi thay đổi chưa lưu sẽ bị mất; hãy sao chép nội dung cần giữ trước.", "Đọc lại văn bản", {
    confirmButtonText: "Đọc lại", cancelButtonText: "Hủy", type: "warning", closeOnClickModal: false,
  }).then(() => true, () => false);
  if (!confirmed || generating.value || textReloading.value) return;
  const fromDisk = textReady.value || !!textSnapshot || !!data.value.textPath;
  textReloading.value = true;
  textReady.value = false;
  await textSaving.catch(() => {});
  textLoading = loadText(fromDisk);
  await textLoading;
}

watch(() => outputs.value.text.value, async (value) => {
  if (!textReady.value) return;
  documentState.dirty = true;
  if (generating.value) return;
  try { await saveText(value); }
  catch (error) { ElMessage.error(error instanceof Error ? error.message : "Lưu văn bản thất bại"); }
}, { flush: "sync" });
nodeEvent.on("copy", () => {
  if (!textReady.value) throw new Error("Văn bản chưa được tải");
  return { textPath: undefined, textSnapshot: outputs.value.text.value };
});

onMounted(loadModels);

async function loadModels() {
  if (modelsLoading.value) return;
  modelsLoading.value = true;
  try {
    models.value = await ai.getModels();
    // A new node requires explicit model selection when several models exist.
    if (!model.value && models.value.length === 1) model.value = getNodeModelKey(models.value[0]!);
  } catch (error) {
    if (error instanceof Error && error.name !== "AbortError") ElMessage.error(error.message);
  } finally {
    modelsLoading.value = false;
  }
}

async function recoveryScope() {
  return { directory: (await textFiles.list()).directory, nodeId: node.id };
}
async function historyRequest(path: string, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({ ...await recoveryScope(), ...extra });
  const response = await fetch(`/api/ai/generate/${path}?${query}`, { headers: { "x-toonflow-workspace": "1" }, cache: "no-store", signal: AbortSignal.timeout(10000) });
  const result = await response.json();
  if (!response.ok || result.code !== 200) throw new Error(result.message || "Không đọc được lịch sử AI.");
  return result.data;
}
async function openHistory() {
  if (historyBusy.value || !textReady.value) return;
  historyBusy.value = true;
  historyDialog.value = true;
  history.value = [];
  try { history.value = await historyRequest("history"); }
  catch (error) { ElMessage.error(error instanceof Error ? error.message : "Không đọc được lịch sử AI."); }
  finally { historyBusy.value = false; }
}
async function viewHistory(item: HistoryItem) {
  if (historyBusy.value) return;
  historyBusy.value = true;
  try {
    const result = await historyRequest("history/result", { requestId: item.requestId });
    if (result.state !== "completed" || typeof result.text !== "string") throw new Error("Yêu cầu chưa có kết quả hoàn chỉnh.");
    historyResult.value = result.text;
    recoveryDialog.value = true;
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : "Không đọc được kết quả AI."); }
  finally { historyBusy.value = false; }
}
async function readRecovery() {
  const scope = await recoveryScope();
  const query = new URLSearchParams(scope);
  const response = await fetch(`/api/ai/generate/recovery?${query}`, { headers: { "x-toonflow-workspace": "1" }, cache: "no-store", signal: AbortSignal.timeout(10000) });
  const result = await response.json();
  if (!response.ok || result.code !== 200) throw new Error(result.message || "Không kiểm tra được biên nhận.");
  recovery.value = result.data;
  recoveryReady.value = true;
  return recovery.value;
}
async function refreshRecovery() {
  if (recoveryBusy.value || !textReady.value) return;
  recoveryBusy.value = true;
  try { await readRecovery(); }
  catch { recoveryReady.value = false; }
  finally { recoveryBusy.value = false; }
}
async function acknowledgeRecovery(item: Recovery) {
  const scope = await recoveryScope();
  const response = await fetch("/api/ai/generate/recovery/ack", { method: "POST", headers: { "Content-Type": "application/json", "x-toonflow-workspace": "1" },
    body: JSON.stringify({ ...scope, requestId: item.requestId }), signal: AbortSignal.timeout(10000) });
  const result = await response.json();
  if (!response.ok || result.code !== 200) throw new Error(result.message || "Không đóng được biên nhận.");
  recovery.value = null;
  recoveryDialog.value = false;
}
async function applyRecovery() {
  const item = recovery.value;
  if (!item || item.state !== "completed" || !item.text?.trim() || generating.value || recoveryBusy.value) return;
  generating.value = true;
  try {
    await textSaving;
    if (!textSnapshot || documentState.error) throw new Error("Hãy xử lý lỗi lưu văn bản trước.");
    if (outputs.value.text.value !== item.text) {
      if (textSnapshot.revision !== item.revision) throw new Error("Văn bản đã được chỉnh sửa sau khi gửi. Hãy xem và sao chép kết quả, không tự ghi đè.");
      await saveText(item.text);
      outputs.value.text.value = item.text;
      documentState.dirty = false; documentState.error = "";
    }
    await acknowledgeRecovery(item);
    generationIssue.value = "";
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : "Không thể phục hồi văn bản."); }
  finally { generating.value = false; }
}
async function dismissRecovery() {
  const item = recovery.value;
  if (!item || item.state === "pending" || generating.value || recoveryBusy.value) return;
  const confirmed = await ElMessageBox.confirm("Chỉ đóng biên nhận sau khi đã kiểm tra kết quả cũ. Nếu trạng thái chưa xác định, AI có thể đã xử lý yêu cầu. Đóng không gửi lại và không xóa lịch sử.", "Đóng biên nhận", { confirmButtonText: "Đóng biên nhận", cancelButtonText: "Hủy", type: "warning" }).then(() => true, () => false);
  if (!confirmed || recovery.value?.requestId !== item.requestId || generating.value || recoveryBusy.value) return;
  recoveryBusy.value = true;
  try { await acknowledgeRecovery(item); }
  catch (error) { ElMessage.error(error instanceof Error ? error.message : "Không đóng được biên nhận."); }
  finally { recoveryBusy.value = false; }
}

async function generateText() {
  const choice = selectedModel.value;
  if (!textReady.value || generating.value || recoveryBusy.value || recovery.value || !choice || !prompt.value.trim()) return;
  const recoverable = choice.providerId === "mac2ApiText";
  const chromeTabId = data.value.chromeTabId;
  generating.value = true;
  generationIssue.value = "";
  receivedChars.value = 0;
  try {
    if (refList.value.some(item => item.value === undefined)) throw new Error("Node tham chiếu chưa có nội dung, hãy bổ sung nội dung");
    await textSaving;
    if (documentState.error) throw new Error("Hãy xử lý lỗi lưu văn bản trước khi tạo mới.");
    if (["mac2ApiText", "muse2Api"].includes(choice.providerId) && refList.value.some(item => item.dataType === "IMAGE" || item.dataType === "VIDEO")) throw new Error("Model chỉ nhận văn bản. Bỏ ảnh hoặc video tham chiếu trước khi gửi.");
    await requireChromeTab(choice, chromeTabId, "text");
    const references = refList.value
      .filter(item => item.value !== undefined && (item.dataType === "STRING" || item.dataType === "IMAGE" || item.dataType === "VIDEO" || item.dataType === "FILE"))
      .map(item => item.dataType === "STRING" ? { dataType: item.dataType, value: item.value } : { dataType: item.dataType, value: { ...item.value } });
    const input = { ...getNodeModelIdentity(choice), prompt: prompt.value.trim(), references, chromeTabId };
    const directory = recoverable || references.some(item => item.dataType !== "STRING") ? (await textFiles.list()).directory : undefined;
    if (recoverable) {
      if (await readRecovery()) throw new Error("Node còn biên nhận cũ, hãy kiểm tra trước khi gửi.");
      if (!textSnapshot) throw new Error("Chưa có bản lưu văn bản để phục hồi.");
    }
    const requestId = recoverable ? createNodeRequestId() : undefined;
    const result = await ai.generate({
      ...input,
      directory,
      requestId, recovery: recoverable ? { nodeId: node.id, revision: textSnapshot!.revision } : undefined,
      onEvent(event) {
        if (event.type === "text") receivedChars.value += event.delta.length;
      },
    });
    if (!result.text.trim()) throw new Error("AI trả về văn bản rỗng.");
    // Save with the existing revision check before exposing the new output.
    await saveText(result.text);
    outputs.value.text.value = result.text;
    documentState.dirty = false;
    documentState.error = "";
    if (recoverable) {
      const item = await readRecovery();
      if (item && item.requestId === requestId && item.state === "completed") await acknowledgeRecovery(item);
    }
  } catch (error) {
    generationIssue.value = `${error instanceof Error ? error.message : "Tạo văn bản thất bại"} Nội dung cũ được giữ; không tự gửi lại.`;
    if (error instanceof Error && error.name !== "AbortError") ElMessage.error(generationIssue.value);
    if (recoverable) { try { await readRecovery(); } catch { recoveryReady.value = false; } }
  } finally {
    generating.value = false;
  }
}
const promptModel = computed({ get: () => data.value.promptModel ?? [], set: (value: PromptModel) => { data.value.promptModel = value; } });

nodeTools.register({
  name: "setText",
  description: "Chỉnh sửa đầu ra văn bản của node này",
  parameters: z.strictObject({ text: z.string() }),
  async execute({ text }) {
    if (!textReady.value) throw new Error("Văn bản chưa được tải");
    if (generating.value) throw new Error("Đang tạo văn bản, hãy chỉnh sửa sau");
    if (outputs.value.text.value === text) await saveText(text);
    else { outputs.value.text.value = text; await textSaving; }
    return { text };
  },
});
</script>

<style lang="scss" scoped>
.historyRow { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 10px 0; border-bottom: 1px solid var(--el-border-color-light); }
.historyRow p { margin: 4px 0 0; font-size: 12px; color: var(--el-text-color-secondary); }
.textEditor {
  height: min(560px, calc(100dvh - 144px));
  min-height: 0;

  &.fullscreen {
    height: calc(100dvh - 112px);
  }
}

.textContent {
  min-height: 110px;

  &.resized {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;

    .textPreview {
      flex: 1;
      min-height: 0;
      max-height: none;
    }

    .textActions { flex-shrink: 0; }
  }

  &.empty {
    display: flex;
    align-items: center;
    justify-content: center;

  }

  .textPreview {
    min-height: 110px;
    max-height: 240px;
    overflow: auto;
    overflow-wrap: anywhere;
    user-select: none;
  }

  .textActions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 4px;
    :deep(.el-button) { margin-left: 0; }
  }
}
.readFull { max-height: 70dvh; overflow: auto; overflow-wrap: anywhere; }

.promptCard {
  .promptHeader {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  .promptFooter {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;

    .modelSelect {
      width: 190px;
      min-width: 0;

      &:deep(.el-select__wrapper) {
        gap: 6px;
        padding: 0;
        box-shadow: none;
        background: transparent;
      }
    }

    .promptActions {
      display: flex;
      align-items: center;
      gap: 12px;

      .toolButton {
        width: 28px;
        height: 28px;
        padding: 0;
      }

      .generationCount {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        color: var(--el-text-color-secondary);
        font-size: 12px;
      }

      .sendButton {
        width: 32px;
        height: 32px;
        margin: 0;
        padding: 0;
        --el-button-bg-color: var(--el-text-color-primary);
        --el-button-border-color: transparent;
        --el-button-text-color: var(--el-bg-color);
        --el-button-hover-bg-color: var(--el-text-color-regular);
        --el-button-hover-border-color: transparent;
        --el-button-hover-text-color: var(--el-bg-color);
      }
    }
  }
}
</style>
