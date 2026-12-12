<template>
  <section ref="studioRoot" class="mediaStudio" :class="{ embeddedStudio: embedded }" :aria-label="title">
    <header class="studioHeader">
      <div class="studioTitle"><span class="studioMark"><icon-photo v-if="kind === 'image'" :size="22" /><icon-video v-else :size="22" /></span><div><h1>{{ title }}</h1><p>AI và tài nguyên Toonflow · {{ runningCount }} đang tạo · {{ waitingCount }} đang chờ</p></div></div>
      <div class="headerActions">
        <slot v-if="kind === 'video'" name="videoTools" :context="context" :result="currentResult" :preferredModel="draft.model" />
        <el-button ref="settingsToggle" :icon="IconSettings" :aria-expanded="settingsVisible" :aria-controls="settingsId"
          @click="settingsVisible ? closeSettings() : openSettingsPanel()">Thông số</el-button>
        <el-button :icon="IconRefresh" :loading="modelsLoading" aria-label="Làm mới mô hình và trạng thái tác vụ" @click="refresh">Làm mới</el-button>
      </div>
    </header>
    <el-alert v-if="error" class="studioNotice" :title="error" type="error" showIcon closable @close="error = ''" />
    <div class="studioBody" :class="{ settingsClosed: !settingsVisible }">
      <aside class="studioHistory" aria-label="Lịch sử tác vụ">
        <div class="sectionHeading"><h2><icon-history :size="17" /> Lịch sử tác vụ</h2></div>
        <div class="historyToolbar">
          <el-select v-model="historyFilter" size="small" aria-label="Lọc lịch sử">
            <el-option label="Tất cả tác vụ" value="all" />
            <el-option v-for="(label, state) in stateLabels" :key="state" :label="label" :value="state" />
          </el-select>
          <span>{{ filteredJobs.length }} tác vụ</span>
        </div>
        <div v-if="visibleJobs.length" class="taskList">
          <button v-for="job in visibleJobs" :key="job.id" type="button" class="taskRow" :class="{ selected: selectedJob?.id === job.id }"
            :aria-current="selectedJob?.id === job.id ? 'true' : undefined" @click="selectJob(job)">
            <span class="taskDescription">
              <strong>{{ job.prompt }}</strong>
              <small>{{ job.modelLabel }}</small>
            </span>
            <span class="taskMeta"><el-tag :type="statusTag(job.state)" size="small">{{ stateLabels[job.state] }}</el-tag><time>{{ formatDate(job.createdAt) }}</time></span>
          </button>
        </div>
        <p v-else class="historyEmpty">{{ jobs.length ? 'Không có tác vụ phù hợp' : 'Chưa có tác vụ' }}</p>
        <el-button v-if="filteredJobs.length > shown" text @click="shown += 20">Xem thêm</el-button>
      </aside>
      <div class="studioWorkspace">
        <section class="studioStage" aria-label="Kết quả tạo">
          <template v-if="selectedJob">
            <div class="stageHeader"><div class="resultHeading"><el-tag :type="statusTag(selectedJob.state)" size="small">{{ stateLabels[selectedJob.state] }}</el-tag><span>{{ selectedJob.modelLabel }}</span></div><time>{{ formatDate(selectedJob.createdAt) }}</time></div>
            <div class="stageMedia"><studioPreview v-if="currentResult" :key="currentResult.path" :context="context" :media="currentResult" :label="selectedJob.prompt" large /><div v-else class="resultPlaceholder"><icon-loader-2 v-if="['pending','running'].includes(selectedJob.state)" :size="36" class="spinning" /><icon-alert-circle v-else-if="selectedJob.error" :size="36" /><icon-sparkles v-else :size="36" /><h2>{{ stateLabels[selectedJob.state] }}</h2><p>{{ selectedJob.error || (selectedJob.state === 'pending' ? 'Yêu cầu đã được lưu vào hàng chờ của xưởng.' : selectedJob.state === 'running' ? 'Bạn có thể tiếp tục soạn prompt khác trong khi chờ kết quả.' : 'Prompt và thông số đã được lưu trong dự án.') }}</p></div></div>
            <div class="stageDetails"><div v-if="selectedJob.results.length > 1" class="resultActions"><el-button v-for="(result, index) in selectedJob.results" :key="result.path" size="small" :type="result.path === currentResult?.path ? 'primary' : 'default'" @click="resultIndex = index">Kết quả {{ index + 1 }}</el-button></div><details><summary class="jobSummary">{{ selectedJob.prompt }}</summary><p class="jobPrompt">{{ selectedJob.request.prompt }}</p><p>Mã tác vụ: <code>{{ selectedJob.id }}</code></p><p v-if="selectedJob.finishedAt">Thời gian xử lý: {{ Math.max(0, Math.round((selectedJob.finishedAt - (selectedJob.startedAt || selectedJob.createdAt)) / 1000)) }} giây</p></details><small>{{ selectedJob.request.ratio || 'Tỷ lệ mặc định' }} · {{ selectedJob.request.resolution || selectedJob.request.size || 'Độ phân giải mặc định' }}{{ selectedJob.request.duration ? ` · ${selectedJob.request.duration} giây` : '' }}</small><p v-if="currentResult && selectedJob.error" class="studioError" role="alert">{{ selectedJob.error }}</p>
              <div class="resultActions"><el-button v-if="currentResult" size="small" :icon="IconFolderPlus" @click="context.saveAsset(currentResult)">Lưu vào kho</el-button><el-button v-if="kind === 'image' && currentResult && hasCharacterLibrary" size="small" :icon="IconUsersGroup" @click="saveCharacterResult">Lưu vào Kho nhân vật</el-button><el-button v-if="currentResult" size="small" :icon="IconLayoutDashboard" @click="sendToCanvas([currentResult])">Đưa vào Canvas</el-button><el-button size="small" @click="reuseJob(selectedJob)">Dùng lại prompt và thông số</el-button><el-button v-if="['notSubmitted','pending','running','interrupted'].includes(selectedJob.state)" size="small" type="danger" plain :disabled="busy" @click="cancel(selectedJob)">Hủy</el-button><el-button v-if="['notSubmitted','interrupted'].includes(selectedJob.state)" size="small" type="primary" :disabled="busy" @click="recover(selectedJob)">{{ selectedJob.state === 'notSubmitted' ? 'Gửi yêu cầu đã lưu' : 'Kiểm tra lại' }}</el-button><el-button v-if="['failed','cancelled'].includes(selectedJob.state)" size="small" :disabled="busy" @click="retry(selectedJob)">Tạo lại</el-button></div>
            </div>
          </template>
          <div v-else class="resultPlaceholder emptyStage">
            <span class="emptyMark"><icon-photo v-if="kind === 'image'" :size="32" /><icon-video v-else :size="32" /></span>
            <h2>Chưa có kết quả</h2>
            <p>{{ selected ? 'Nhập mô tả bên dưới để bắt đầu tạo.' : 'Chọn mô hình để bắt đầu tạo.' }}</p>
            <el-button v-if="!selected" plain @click="openSettingsPanel('model')">Chọn mô hình</el-button>
          </div>
        </section>
        <form class="studioComposer" aria-label="Soạn prompt và tạo nội dung" @submit.prevent="submit" @dragover.prevent @drop="dropFiles">
          <div v-if="incomingPrompt" class="promptTransfer"><strong>{{ incomingPrompt.title || 'Prompt từ thư viện' }}</strong><details><summary>Xem mẫu mới</summary><p class="incomingText">{{ incomingPrompt.prompt }}</p></details><div class="resultActions"><el-button size="small" type="primary" :disabled="busy || !ready" @click="applyIncoming">Áp dụng mẫu</el-button><el-button size="small" @click="skipIncoming">Giữ nháp hiện tại</el-button></div></div>
          <div class="composerToolbar"><div class="referenceActions"><el-button size="small" :icon="IconPaperclip" :disabled="busy || !ready" @click="showReferences">Tham chiếu{{ references.length ? ` · ${references.length}` : '' }}</el-button><el-button size="small" :icon="IconSparkles" :disabled="busy || !draft.prompt.trim()" @click="openWriter">Viết prompt</el-button><el-button v-if="context.openPromptLibrary" size="small" :disabled="busy" @click="openLibrary">Thư viện prompt</el-button></div><div class="composerSummary"><span v-if="draft.styleId || draft.style"><icon-books :size="13" /> Có phong cách</span><span>{{ selected?.label || 'Chưa chọn mô hình' }}</span><span v-if="draft.ratio">{{ draft.ratio }}</span><span v-if="draft.size">{{ draft.size }}</span><span v-if="draft.duration">{{ draft.duration }} giây</span></div></div>

          <input ref="fileInput" hidden type="file" multiple accept="image/*,video/*,.txt,text/plain" @change="chooseFiles" />
          <div class="promptLabel"><span>Mô tả ý tưởng</span><small>{{ draft.prompt.length.toLocaleString('vi-VN') }} / 100.000</small></div>
          <promptInput v-model="promptModel" v-model:text="draft.prompt" :references="referenceMentions" :selectAsset="selectPromptAsset" :attachCharacter="hasCharacterLibrary ? attachCharacter : undefined"
            :disabled="busy || !ready" ariaLabel="Mô tả ý tưởng" :placeholder="kind === 'image' ? 'Mô tả hình ảnh. Gõ @ để chèn tham chiếu.' : 'Mô tả cảnh quay. Gõ @ để chèn tham chiếu.'"
            @focusout="savePrompt" @referenceInserted="savePrompt" />
          <footer class="composerFooter"><div class="studioEstimate"><el-button text size="small" :loading="quoting" :disabled="busy || !selected || !draft.prompt.trim()" @click="estimate">Ước tính chi phí</el-button><span>{{ quote?.price || 'Theo nhà cung cấp' }}</span><small v-if="quote?.tips">{{ quote.tips }}</small></div><el-button class="createButton" type="primary" nativeType="submit" :icon="IconSparkles" :loading="busy && !quoting" :disabled="busy || !ready || !selected || !draft.prompt.trim()">{{ busy && !quoting ? 'Đang gửi…' : kind === 'image' ? 'Tạo ảnh' : 'Tạo video' }}</el-button></footer>
        </form>
      </div>
      <aside v-show="settingsVisible" :id="settingsId" ref="settingsPanel" class="studioSettings" tabindex="-1" aria-label="Mô hình và thông số tạo" @dragover.prevent @drop="dropFiles">
        <div class="settingsPanelHeading"><h2>Thông số tạo</h2><el-button text size="small" @click="closeSettings">Đóng</el-button></div>
        <nav class="settingsTabs" aria-label="Các phần thiết lập"><button v-for="tab in [{id:'model',label:'Thiết lập'},{id:'context',label:'Phong cách'},{id:'references',label:'Tham chiếu'}]" :key="tab.id" type="button" :class="{active:activePanel===tab.id}" :aria-pressed="activePanel===tab.id" @click="activePanel=tab.id">{{ tab.label }}<small v-if="tab.id==='references' && references.length">{{ references.length }}</small></button></nav>
        <div v-show="activePanel === 'model'">
        <section class="settingsSection"><div class="sectionHeading"><h2>Mô hình AI</h2><el-button v-if="context.openSettings" text size="small" aria-label="Mở cài đặt mô hình AI" @click="context.openSettings('mediaModel')"><icon-settings :size="16" /></el-button></div>
          <label class="fieldLabel">Mô hình {{ kind === 'image' ? 'ảnh' : 'video' }}<el-select v-model="draft.model" filterable :disabled="busy" placeholder="Chọn mô hình" @change="saveSelectedModel"><el-option v-for="item in models" :key="modelKey(item)" :label="`${item.providerLabel} · ${item.label}`" :value="modelKey(item)" /></el-select></label>
          <p v-if="selected" class="fieldHint">{{ selected.label }}</p>
          <el-alert v-else-if="!modelsLoading" title="Chọn mô hình để bắt đầu" type="info" :closable="false" />
        </section>
        <section class="settingsSection"><h2>Thông số đầu ra</h2><imageOutputOptions v-if="kind === 'image'" allowDefault v-model:size="draft.size" v-model:ratio="draft.ratio" v-model:other="draft.other" :model="selected" :sizes="sizes" :ratios="ratios" :disabled="busy || !ready" @update:size="persist" @update:ratio="persist" @update:other="persist" /><div v-else class="studioOptions videoOptions">
          <label class="fieldLabel">Thời lượng
            <el-select v-model="draft.duration" placeholder="Mặc định" :disabled="busy || !durations.length" aria-label="Thời lượng video" @change="saveVideoOutput">
              <el-option label="Mặc định" value="" /><el-option v-for="item in durations" :key="item" :label="`${item} giây`" :value="item" />
            </el-select>
          </label>
          <label class="fieldLabel">Độ phân giải
            <el-select v-model="draft.size" placeholder="Mặc định" :disabled="busy || !sizes.length" aria-label="Độ phân giải video" @change="saveVideoOutput">
              <el-option label="Mặc định" value="" /><el-option v-for="item in sizes" :key="item" :label="item === 'auto' ? 'Tự động' : item" :value="item" />
            </el-select>
          </label>
          <label class="fieldLabel">Tỷ lệ khung hình
            <el-select v-model="draft.ratio" placeholder="Mặc định" :disabled="busy || !ratios.length" aria-label="Tỷ lệ khung hình video" @change="saveVideoOutput">
              <el-option label="Mặc định" value="" /><el-option v-for="item in ratios" :key="item" :label="item" :value="item" />
            </el-select>
          </label>
        </div>
          <p v-if="kind === 'video' && outputNotice" class="outputNotice" role="status">{{ outputNotice }}</p>
          <label v-if="kind === 'video'" class="fieldLabel">Chế độ tham chiếu<el-select :modelValue="JSON.stringify(draft.mode)" :disabled="busy" @update:modelValue="value => { draft.mode = JSON.parse(value); }" @change="persist"><el-option v-for="item in modes" :key="JSON.stringify(item.value)" :value="JSON.stringify(item.value)" :label="item.label" /></el-select></label>
          <details v-if="kind === 'video' && selected?.rules?.length" class="providerOptions">
            <summary>Tùy chọn nhà cung cấp</summary>
            <modelForm v-model="draft.other" :rules="selected.rules" :disabled="busy" @update:modelValue="persist" />
          </details>
        </section>
        <details class="settingsSection"><summary>Tạo hàng loạt và hàng chờ</summary><div class="studioOptions"><label class="fieldLabel">Số tác vụ<el-input-number v-model="draft.count" :min="1" :max="100" :disabled="busy" @change="persist" /></label><label class="fieldLabel">Chạy cùng lúc<el-select v-model="draft.queueLimit" :disabled="busy" @change="changeQueueLimit"><el-option v-for="limit in 10" :key="limit" :value="limit" :label="String(limit)" /></el-select></label></div><el-checkbox v-model="draft.batch" :disabled="busy" @change="persist">Mỗi dòng prompt là một tác vụ</el-checkbox></details>
        </div>
        <section v-show="activePanel === 'context'" class="settingsSection contextSection"><div class="sectionHeading"><h2>Phong cách chung</h2></div><p class="fieldHint">Chọn một lần, dùng nhất quán trong ảnh, video và Huobao.</p><stylePicker v-model="draft.styleId" v-model:localText="draft.style" :context="context" :plugin="`${kind}Studio`" :disabled="busy || !ready" @change="persist" /><div class="contextNote"><icon-books :size="18" /><p>Mỗi lần viết prompt hoặc tạo sản phẩm đều đọc lại toàn bộ phong cách, tài liệu .txt và tham chiếu. AI không cần nhớ tác vụ trước.</p></div></section>
        <details v-if="activePanel === 'context' && draft.promptHistory.length" class="settingsSection"><summary>Lịch sử nháp ({{ draft.promptHistory.length }}/5)</summary><div v-for="version in draft.promptHistory" :key="version.savedAt" class="draftVersion"><details><summary>{{ formatDate(version.savedAt) }}</summary><p class="incomingText">{{ version.prompt }}</p></details><el-button size="small" :disabled="busy" @click="restorePrompt(version)">Dùng bản này</el-button></div></details>
          <div v-show="activePanel === 'references'" class="referencePanel"><h2>Tài liệu tham chiếu</h2><p class="fieldHint">Thứ tự dưới đây là số tham chiếu gửi cho AI. Với video ảnh đầu/cuối, ảnh số 1 và 2 giữ vai trò tương ứng.</p><div class="referenceArea"><div v-for="item in references" :key="item.path" class="referenceItem"><studioPreview :context="context" :media="item" :label="item.label" compact /><small :title="item.label">{{ referenceNumber(item) }}. {{ item.label }}</small><div v-if="draft.references.some(ref => ref.path === item.path)" class="referenceOrder"><el-button size="small" text :disabled="busy || draft.references[0]?.path === item.path" :aria-label="`Đưa ${item.label} lên trước`" @click="moveReference(item.path,-1)">←</el-button><el-button size="small" text :disabled="busy || draft.references.at(-1)?.path === item.path" :aria-label="`Đưa ${item.label} về sau`" @click="moveReference(item.path,1)">→</el-button></div><el-button v-if="draft.references.some(ref => ref.path === item.path)" circle size="small" :icon="IconX" :disabled="busy" :aria-label="`Bỏ ${item.label}`" @click="removeReference(item.path)" /><small v-else>Từ Canvas</small></div><button type="button" class="referenceAdd" :disabled="busy || !ready" @click="fileInput?.click()"><icon-plus :size="20" /><span>Tải tệp lên</span></button></div><div class="referenceActions"><el-button size="small" :disabled="busy || !ready" @click="pickAssets">Chọn từ kho</el-button><el-button v-if="hasCharacterLibrary" size="small" :icon="IconUsersGroup" :disabled="busy || !ready" @click="pickCharacter">Kho nhân vật</el-button><el-button v-if="kind === 'image' && currentResult" size="small" :disabled="busy" @click="useReference(currentResult)">Dùng ảnh kết quả</el-button><small>Kéo thả ảnh, video hoặc .txt vào khung soạn.</small></div></div>
      </aside>

    </div>

    <el-dialog v-model="writerVisible" title="Trợ lý viết prompt" width="min(920px,95vw)" appendToBody :closeOnClickModal="false" :closeOnPressEscape="!busy" :showClose="!busy" class="studioWriterDialog">
      <p class="writerIntro">AI nhận ý tưởng gốc, phong cách chung, tài liệu và các tham chiếu cho một tác vụ độc lập. Bạn xem và áp dụng kết quả trước khi tạo.</p>
      <div class="writerModelRow"><label class="fieldLabel">AI viết prompt<modelSelect v-model="draft.textModel" :empty="!textModels.length" :loading="textModelsLoading" :disabled="busy" filterable placeholder="Chọn mô hình văn bản của Toonflow" @change="writerError = ''; persist()"><el-option v-for="item in textModels" :key="modelKey(item)" :label="`${item.providerLabel} · ${item.label}`" :value="modelKey(item)" /></modelSelect></label><el-button :icon="IconRefresh" :loading="textModelsLoading" :disabled="busy" aria-label="Tải lại mô hình văn bản" @click="loadTextModels(true)" /><el-button v-if="context.openSettings" :disabled="busy" @click="context.openSettings('languageModel')">Cài đặt AI văn bản</el-button></div>
      <el-alert v-if="textModelsError || (!textModelsLoading && !textModels.length)" :title="textModelsError || 'Toonflow chưa có mô hình văn bản khả dụng. Thêm hoặc bật mô hình trong Cài đặt AI văn bản, rồi bấm tải lại.'" type="warning" :closable="false" showIcon />
      <el-alert v-else-if="draft.textModel && !selectedTextModel" title="Mô hình đã lưu không còn khả dụng. Hãy chọn lại; ứng dụng không tự đổi sang mô hình khác." type="warning" :closable="false" />
      <div class="writerColumns"><section><h3>Yêu cầu của bạn</h3><p class="writerOriginal">{{ draft.prompt }}</p><label class="fieldLabel">Hướng dẫn cho AI<el-input v-model="draft.instructions" type="textarea" :rows="5" :disabled="busy" @change="persist" /></label></section><section><h3>Prompt đề xuất</h3><promptInput v-if="writerVisible" v-model="writerModel" v-model:text="writerResult" :references="referenceMentions" :selectAsset="selectPromptAsset" :attachCharacter="hasCharacterLibrary ? attachCharacter : undefined" :disabled="busy" ariaLabel="Prompt đề xuất" placeholder="Bấm Viết prompt hoặc nhập nội dung. Gõ @ để chèn tham chiếu." /><p class="fieldHint">{{ references.length }} tham chiếu · {{ draft.styleId || draft.style ? 'Có tài liệu phong cách' : 'Chưa chọn phong cách' }}</p></section></div>
      <el-alert v-if="writerError" :title="writerError" type="error" :closable="false" showIcon />
      <template #footer><el-button :disabled="busy" @click="writerVisible = false">Đóng</el-button><el-button :loading="busy" :disabled="!selectedTextModel || !draft.prompt.trim() || textModelsLoading" @click="rewrite">{{ writerResult ? 'Viết lại' : 'Viết prompt' }}</el-button><el-button type="primary" :disabled="busy || !writerResult.trim()" @click="applyWriter">Áp dụng prompt</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onMounted, onScopeDispose, reactive, ref, shallowRef, useId, watch } from "vue";
import { ElAlert, ElButton, ElCheckbox, ElDialog, ElInput, ElInputNumber, ElOption, ElSelect, ElTag } from "element-plus";
import { IconAlertCircle, IconBooks, IconFolderPlus, IconHistory, IconLayoutDashboard, IconLoader2, IconPaperclip, IconPhoto, IconPlus, IconRefresh, IconSettings, IconSparkles, IconUsersGroup, IconVideo, IconX } from "@tabler/icons-vue";
import type { NodeAiModel, NodeMediaModel, NodeMediaResult, NodeMediaPrice, NodeVideoRequest } from "@toonflow/nodes-scaffold/nodeAi";
import { isCharacterImage, useCharacterLibrary } from "../characterReferences";
import type { StudioContext, StudioReference, StudioStyle } from "../studioContext";
import type { ReferenceMention } from "../useNodeReferences";
import type { AnyTagProps } from "x-sender";
import { findNodeModel, getNodeModelIdentity, getNodeModelKey, subscribeNodeModels, useNodeModelMemory } from "@toonflow/nodes-scaffold/nodeAi";
import stylePicker from "./stylePicker.vue";
import modelSelect from "./modelSelect.vue";
import imageOutputOptions from "./imageOutputOptions.vue";
import modelForm from "./modelForm.vue";
import studioPreview from "./studioPreview.vue";
import promptInput from "./promptInput.vue";
import { describeStudioError } from "../studioRequests";
import { getPromptText, promptReferencePattern } from "../promptText";
import { getMediaMimeType } from "../mediaTypes";
import { pendingPrompt, finishPrompt, type PromptTransfer } from "../promptTransfer";
import { getVideoRatios, imageRatioOptions, imageSizeOptions } from "@toonflow/providers";
const props = defineProps<{ kind: "image" | "video"; context: StudioContext; embedded?: boolean }>();
const characterLibrary = useCharacterLibrary();
const hasCharacterLibrary = computed(() => characterLibrary?.directory.value === props.context.directory);
const studioRoot = ref<HTMLElement>();
const settingsPanel = ref<HTMLElement>();
const settingsToggle = ref<InstanceType<typeof ElButton>>();
const settingsId = useId();
type Job = { id: string; createdAt: number; prompt: string; modelLabel: string; state: "notSubmitted" | "pending" | "running" | "interrupted" | "succeeded" | "failed" | "cancelled"; request: NodeVideoRequest & { size?: string }; results: NodeMediaResult[]; startedAt?: number; finishedAt?: number; error?: string; contextSnapshot?: { style: string; references: StudioReference[] } };
type DraftVersion = { prompt: string; savedAt: number; referenceTokens?: Record<string, string> };
const title = computed(() => props.kind === "image" ? "Xưởng tạo ảnh" : "Xưởng tạo video");
const stateLabels = { notSubmitted: "Chưa gửi tới AI", pending: "Đang chờ", running: "Đang tạo", interrupted: "Cần xác minh tác vụ", succeeded: "Hoàn thành", failed: "Thất bại", cancelled: "Đã hủy" };
const defaultInstructions = "Viết prompt tạo sản phẩm hoàn chỉnh, chi tiết và nhất quán. Đọc toàn bộ tài liệu phong cách và các tham chiếu trước. Mỗi tác vụ là cuộc trò chuyện độc lập; không được giả định có trí nhớ. Giữ đúng đối tượng, bố cục, tỷ lệ, thời lượng và yêu cầu gốc. Chỉ trả prompt hoàn chỉnh.";
const draft = reactive({ prompt: "", style: "", styleId: "", instructions: defaultInstructions, model: "", textModel: "", ratio: "", size: "", duration: "" as number | "", mode: "text" as NonNullable<NodeVideoRequest["mode"]>, count: 1, queueLimit: 1, selectedJobId: "", promptHistory: [] as DraftVersion[], batch: false, references: [] as StudioReference[], other: {} as Record<string, unknown> });
const references = computed(() => [...new Map([...(props.context.references?.() ?? []), ...draft.references].map(item => [item.path, item])).values()]);
const referenceMentions = computed<ReferenceMention[]>(() => {
  let media = 0, documents = 0;
  return references.value.flatMap(item => {
    const type = item.mimeType.startsWith("image/") ? "IMAGE" : item.mimeType.startsWith("video/") ? "VIDEO" : isTextReference(item) ? "FILE" : undefined;
    if (!type) return [];
    const value = type === "FILE" ? `{{doc ${++documents}}}` : `{{ref ${++media}}}`;
    return [{ id: item.path, name: referenceNumber(item), label: item.label, dataType: type, value, avatar: characterLibrary?.previews.get(item.path) }];
  });
});
watch(references, items => { if (hasCharacterLibrary.value) for (const item of items.filter(item => isCharacterImage(item.path))) void characterLibrary?.preview(item); }, { immediate: true });
const referenceByPath = computed(() => new Map(referenceMentions.value.map(item => [item.id, item])));
const promptModel = ref<AnyTagProps[][]>([]);
const writerModel = ref<AnyTagProps[][]>([]);
const models = shallowRef<NodeMediaModel[]>([]);
const textModels = ref<NodeAiModel[]>([]);
const jobs = ref<Job[]>([]);
const jobsById = computed(() => new Map(jobs.value.map(job => [job.id, job])));
const incomingPrompt = ref<PromptTransfer>();
const selected = computed(() => findNodeModel(models.value, draft.model));
const selectedTextModel = computed(() => findNodeModel(textModels.value, draft.textModel));
const textMemory = useNodeModelMemory("text");
const mediaMemory = useNodeModelMemory(props.kind);
const activePanel = ref("model");
const writerResult = ref("");
const writerError = ref("");
const textModelsError = ref("");
const textModelsLoading = ref(false);
const activeStyleName = ref("");
const modeLabels: Record<string, string> = { text: "Từ văn bản", singleImage: "Ảnh đầu", startEndRequired: "Ảnh đầu và ảnh cuối", endFrameOptional: "Ảnh đầu, ảnh cuối tùy chọn", startFrameOptional: "Ảnh cuối, ảnh đầu tùy chọn" };
const modes = computed(() => (selected.value?.mode?.length ? selected.value.mode : ["text"]).map(value => ({ value, label: Array.isArray(value) ? `Tham chiếu đa phương tiện (${value.map(part => part.replace(/^imageReference:(\d+)$/, "tối đa $1 ảnh").replace(/^videoReference:(\d+)$/, "tối đa $1 video").replace(/^audioReference:(\d+)$/, "tối đa $1 tệp âm thanh")).join(", ")})` : modeLabels[value] || value })));
const durations = computed(() => [...new Set(selected.value?.durationResolutionMap?.flatMap(item => item.duration) ?? [])]);
const compatible = computed(() => selected.value?.durationResolutionMap?.filter(item => !draft.duration || item.duration.includes(Number(draft.duration))) ?? []);
const ratios = computed(() => props.kind === "image" ? imageRatioOptions(selected.value, draft.ratio) : selected.value
  ? getVideoRatios(selected.value.durationResolutionMap, draft.duration || undefined, draft.size || undefined)
  : []);
const sizes = computed(() => props.kind === "image" ? imageSizeOptions(selected.value, draft.size) : [...new Set(compatible.value.flatMap(item => item.resolution))]);
const shown = ref(20);
const historyFilter = ref("all");
const filteredJobs = computed(() => [...jobs.value].reverse().filter(job => historyFilter.value === "all" || job.state === historyFilter.value));
const visibleJobs = computed(() => filteredJobs.value.slice(0, shown.value));
const selectedJob = computed(() => jobsById.value.get(draft.selectedJobId) ?? jobs.value.at(-1));
const resultIndex = ref(0);
const currentResult = computed(() => selectedJob.value?.results[resultIndex.value] ?? selectedJob.value?.results[0]);
const runningCount = computed(() => jobs.value.filter(job => job.state === "running").length);
const waitingCount = computed(() => jobs.value.filter(job => job.state === "pending").length);
const modelsLoading = ref(false);
const writerVisible = ref(false);
const settingsVisible = ref(true);
const quoting = ref(false);
const quote = ref<NodeMediaPrice | null>();
const outputNotice = ref("");
let previousPrompt: Pick<DraftVersion, "prompt" | "referenceTokens"> = { prompt: "" };
watch(() => [draft.prompt, draft.model, draft.styleId, draft.style, draft.ratio, draft.size, draft.duration, draft.mode, draft.other, references.value, props.context.referenceText?.()], () => { quote.value = undefined; }, { deep: true });
watch(selected, normalizeVideoOutput);
function normalizeVideoOutput() {
  if (props.kind !== "video" || !selected.value) return;
  const { duration, size, ratio } = draft;
  if (duration && !durations.value.includes(duration)) draft.duration = "";
  if (size && !sizes.value.includes(size)) draft.size = "";
  if (ratio && !ratios.value.includes(ratio)) draft.ratio = "";
  if (draft.duration !== duration || draft.size !== size || draft.ratio !== ratio) {
    outputNotice.value = "Thông số không tương thích đã được chuyển về mặc định của mô hình.";
  }
}
async function saveVideoOutput() {
  outputNotice.value = "";
  await persist();
}
async function saveSelectedModel() {
  if (selected.value) mediaMemory.set(modelKey(selected.value));
  await saveVideoOutput();
}
function formatDate(value: number) { return new Date(value).toLocaleString("vi-VN"); }
function statusTag(state: Job["state"]): "success" | "danger" | "warning" | "info" { return state === "succeeded" ? "success" : state === "failed" ? "danger" : ["running", "interrupted"].includes(state) ? "warning" : "info"; }
function promptLines(text: string): AnyTagProps[][] { return text.split("\n").map(text => [{ type: "Write", text }]); }
function setDraftPrompt(text: string) { draft.prompt = text; promptModel.value = promptLines(text); }
function setWriterResult(text: string) { writerResult.value = text; writerModel.value = promptLines(text); }
function resolvedPrompt(model: AnyTagProps[][]) {
  return getPromptText(model, id => referenceByPath.value.get(id)?.value ?? "");
}
function syncDraftPrompt() { if (promptModel.value.length) draft.prompt = resolvedPrompt(promptModel.value); }
function promptSnapshot() {
  return { prompt: draft.prompt, referenceTokens: Object.fromEntries(referenceMentions.value.map(item => [item.value, item.id])) };
}
function stashPrompt() {
  syncDraftPrompt();
  if (previousPrompt.prompt.trim() && previousPrompt.prompt !== draft.prompt) {
    draft.promptHistory = [{ ...previousPrompt, savedAt: Date.now() }, ...draft.promptHistory.filter(item => item.prompt !== previousPrompt.prompt)].slice(0, 5);
  }
  previousPrompt = promptSnapshot();
}
async function persist() { try { await save(); } catch { /* save reports the error and disables unsafe submissions. */ } }
async function savePrompt() {
  if (!ready.value || busy.value || previousPrompt.prompt === draft.prompt) return;
  stashPrompt(); await persist();
}
async function restorePrompt(version: DraftVersion) {
  setDraftPrompt(version.prompt.replace(promptReferencePattern, marker => {
    const path = version.referenceTokens?.[marker];
    return path ? referenceByPath.value.get(path)?.value ?? "" : marker;
  }));
  stashPrompt(); await persist();
}
async function selectJob(job: Job) { draft.selectedJobId = job.id; resultIndex.value = 0; await persist(); }
async function changeQueueLimit() { try { await save(); await props.context.action(`${props.kind}Studio`, "mediaQueueLimit", { limit: draft.queueLimit }); void processQueue(); } catch (cause) { error.value = message(cause); } }
async function removeReference(path: string) { draft.references = draft.references.filter(item => item.path !== path); await persist(); }
async function openLibrary() { try { stashPrompt(); await save(); await props.context.openPromptLibrary?.(); } catch (cause) { error.value = message(cause); } }
async function reuseJob(job: Job) {
  setDraftPrompt(job.prompt);
  draft.model = JSON.stringify([job.request.providerId, job.request.modelId]);
  draft.ratio = job.request.ratio ?? ""; draft.size = job.request.resolution ?? job.request.size ?? ""; draft.duration = job.request.duration ?? ""; draft.mode = job.request.mode ?? "text"; draft.other = JSON.parse(JSON.stringify(job.request.other ?? {}));
  draft.styleId = ""; draft.style = job.contextSnapshot?.style ?? "";
  draft.references = (job.contextSnapshot ? JSON.parse(JSON.stringify(job.contextSnapshot.references)) as StudioReference[] : undefined) ?? [...job.request.images ?? [], ...job.request.videos ?? [], ...job.request.firstFrame ? [job.request.firstFrame] : [], ...job.request.lastFrame ? [job.request.lastFrame] : []].map((item, index) => ({ ...item, label: `Tham chiếu ${index + 1}` }));
  stashPrompt();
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
function modelKey(item: { providerId: string; modelId: string; routeId?: string }) { return getNodeModelKey(item); }
function message(cause: unknown, kind: "text" | "media" = "media") {
  const response = (cause as { response?: { data?: { message?: unknown; data?: unknown } } } | null)?.response?.data;
  const detail = response?.message;
  if (typeof detail === "string" && detail.trim()) {
    const issues = Array.isArray(response?.data) ? response.data.slice(0, 8).flatMap(item => typeof item === "string" ? [item] : item && typeof item.message === "string" ? [`${Array.isArray(item.path) ? item.path.join(".") + ": " : ""}${item.message}`] : []) : [];
    return describeStudioError([detail, ...issues].join("\n"), (cause as { response?: { status?: number } }).response?.status, kind);
  }
  if (cause instanceof SyntaxError) return "Tệp cấu hình hoặc lịch sử không phải JSON hợp lệ. Dữ liệu gốc được giữ nguyên.";
  return describeStudioError(cause instanceof Error ? cause.message : undefined, (cause as { status?: number } | null)?.status, kind);
}
async function save() {
  if (!ready.value) throw new Error("Lịch sử xưởng chưa sẵn sàng. Hãy tải lại trang trước khi lưu.");
  syncDraftPrompt();
  normalizeVideoOutput();
  const text = JSON.stringify({ version: 1, draft, jobs: jobs.value });
  const next = saveQueue.catch(() => {}).then(async () => {
    const revision = await props.context.files.writeTextSnapshot(path, text, snapshot);
    snapshot = { ...snapshot, text, revision };
  });
  saveQueue = next;
  try { await next; } catch (cause) { ready.value = false; error.value = `Không lưu được tác vụ: ${message(cause)}. Hãy tải lại trang để lấy dữ liệu mới nhất.`; throw cause; }
}
let catalogLoading: Promise<void> | undefined;
async function loadTextModels(fresh = false) {
  textModelsLoading.value = true; textModelsError.value = "";
  try {
    textModels.value = await props.context.ai.getModels(lifetime.signal, fresh);
    const matched = findNodeModel(textModels.value, draft.textModel);
    if (matched) draft.textModel = modelKey(matched);
    else if (!draft.textModel) { const remembered = findNodeModel(textModels.value, textMemory.get()); draft.textModel = remembered ? modelKey(remembered) : textModels.value[0] ? modelKey(textModels.value[0]) : ""; }
  } catch (cause) { if (!disposed) textModelsError.value = message(cause, "text"); }
  finally { textModelsLoading.value = false; }
}
function loadModels(fresh = false): Promise<void> {
  if (catalogLoading) return catalogLoading;
  modelsLoading.value = true;
  catalogLoading = Promise.allSettled([
    props.context.ai.getMediaModels(lifetime.signal, fresh).then(media => {
      models.value = media.filter(item => item.type === props.kind);
      const matched = findNodeModel(models.value, draft.model || mediaMemory.get());
      if (matched) draft.model = modelKey(matched);
    }),
    loadTextModels(fresh),
  ]).then(results => { const failure = results[0]; if (failure?.status === "rejected" && !disposed) error.value = message(failure.reason); }).finally(() => { modelsLoading.value = false; catalogLoading = undefined; });
  return catalogLoading;
}
const unsubscribeModels = subscribeNodeModels(() => { if (!disposed) void loadModels(); });
function refreshOnFocus() { if (!disposed) void loadModels(); }
window.addEventListener("focus", refreshOnFocus);
onScopeDispose(() => { unsubscribeModels(); window.removeEventListener("focus", refreshOnFocus); });
async function refresh() { error.value = ""; await loadModels(true); await processQueue(); }
async function openWriter() { setWriterResult(""); writerVisible.value = true; writerError.value = ""; await loadTextModels(true); }
async function openSettingsPanel(panel = activePanel.value) {
  activePanel.value = panel;
  settingsVisible.value = true;
  await nextTick();
  const element = settingsPanel.value;
  if (!element) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: "nearest" });
}
async function closeSettings() {
  settingsVisible.value = false;
  await nextTick();
  settingsToggle.value?.ref?.focus();
}
function showReferences() { void openSettingsPanel("references"); }
function isTextReference(item: StudioReference) { return item.mimeType === "text/plain" || /\.txt$/i.test(item.path); }
function referenceNumber(item: StudioReference) {
  const media = /^(image|video)\//.test(item.mimeType);
  if (!media && !isTextReference(item)) return "Tệp";
  const group = references.value.filter(media ? ref => /^(image|video)\//.test(ref.mimeType) : isTextReference);
  const number = group.findIndex(ref => ref.path === item.path) + 1;
  if (!media) return `Tài liệu ${number}`;
  if (props.kind === "video" && item.mimeType.startsWith("image/") && ["startEndRequired", "endFrameOptional", "startFrameOptional"].includes(String(draft.mode))) {
    const images = references.value.filter(ref => ref.mimeType.startsWith("image/"));
    const last = images.length === 1 ? draft.mode === "startFrameOptional" : images[1]?.path === item.path;
    return `${last ? "Ảnh cuối" : "Ảnh đầu"} · ${number}`;
  }
  return `Tham chiếu ${number}`;
}
async function moveReference(path: string, offset: number) { const index = draft.references.findIndex(item => item.path === path); const next = index + offset; if (index < 0 || next < 0 || next >= draft.references.length) return; const item = draft.references.splice(index, 1)[0]!; draft.references.splice(next, 0, item); await persist(); }
onMounted(async () => {
  if ((studioRoot.value?.clientWidth ?? Infinity) <= 1080) settingsVisible.value = false;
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
    setDraftPrompt(draft.prompt);
    previousPrompt = promptSnapshot();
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
  try { if (incoming.replaceReferences) draft.references = incoming.references; setDraftPrompt(incoming.prompt); stashPrompt(); await save(); finishPrompt(incoming); incomingPrompt.value = undefined; }
  catch (cause) { error.value = message(cause); }
}
function skipIncoming() { if (incomingPrompt.value) finishPrompt(incomingPrompt.value); incomingPrompt.value = undefined; }
async function selectedStyleText() {
  if (!draft.styleId) { activeStyleName.value = ""; return ""; }
  const style = await props.context.action(`${props.kind}Studio`, "styleRead", { id: draft.styleId }) as StudioStyle;
  activeStyleName.value = style.name;
  return `PHONG CÁCH CHUNG: ${style.name}\nMã: ${style.id} · Phiên bản: ${style.revision}\n${style.text}`;
}
async function documentPrompt(prompt: string, sharedStyle?: string) {
  const styleText = sharedStyle ?? await selectedStyleText();
  const texts: string[] = [];
  for (const item of references.value.filter(isTextReference)) {
    const text = await props.context.files.readText(item.path);
    if (new TextEncoder().encode(text).length > 100000) throw new Error(`Tài liệu ${item.label} vượt quá 100 KB. Hãy rút gọn trước khi gửi.`);
    texts.push(`TÀI LIỆU ${referenceByPath.value.get(item.path)?.value} · ${item.label}\n${text}`);
  }
  const media = references.value.filter(item => /^(image|video)\//.test(item.mimeType));
  const mapping = media.map(item => `${referenceNumber(item)} (${referenceByPath.value.get(item.path)?.value}): ${item.label} (${item.mimeType.startsWith("image/") ? "ảnh" : "video"}).`).join("\n");
  return `Đọc toàn bộ tài liệu và tham chiếu bên dưới trước khi thực hiện yêu cầu. Đây là tác vụ độc lập, không có ngữ cảnh từ cuộc trò chuyện trước. Tạo trực tiếp sản phẩm được yêu cầu.\n\nTÀI LIỆU PHONG CÁCH\n${styleText}\n${draft.style}\n${props.context.referenceText?.() ?? ""}\n${texts.join("\n\n")}\n\nDANH SÁCH THAM CHIẾU\n${mapping}\n\nTHÔNG SỐ ĐẦU RA\nLoại: ${props.kind === "image" ? "ảnh" : "video"}; mô hình: ${selected.value?.label || "chưa chọn"}; tỷ lệ: ${draft.ratio || "mặc định của mô hình"}; độ phân giải: ${draft.size || "mặc định của mô hình"}${props.kind === "image" && draft.other.quality ? `; chất lượng: ${String(draft.other.quality)}` : ""}${props.kind === "video" ? `; thời lượng: ${draft.duration ? `${draft.duration} giây` : "mặc định của mô hình"}; chế độ: ${modes.value.find(item => JSON.stringify(item.value) === JSON.stringify(draft.mode))?.label || JSON.stringify(draft.mode)}` : ""}. Không thay đổi các thông số đã chọn.\n\nYÊU CẦU TẠO\n${prompt}`;
}
function validatePromptReferences(prompt: string) {
  const available = new Set(referenceMentions.value.map(item => item.value));
  for (const [marker] of prompt.matchAll(promptReferencePattern)) {
    if (!available.has(marker)) throw new Error(`Không tìm thấy tài liệu cho ${marker}. Hãy gõ @ trong prompt để chọn lại.`);
  }
}
async function prepareRequests() {
    syncDraftPrompt();
    if (!draft.model || !draft.prompt.trim()) throw new Error("Hãy chọn mô hình và nhập prompt.");
    validatePromptReferences(draft.prompt);
    models.value = (await props.context.ai.getMediaModels(lifetime.signal, true)).filter(item => item.type === props.kind);
    const model = selected.value;
    if (!model) throw new Error("Mô hình đã chọn không còn khả dụng. Hãy chọn lại trong phần Thiết lập.");
    normalizeVideoOutput();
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
    const sharedStyle = await selectedStyleText();
    const contextPrompt = await documentPrompt("", sharedStyle);
    for (const prompt of input) for (let index = 0; index < draft.count; index++) {
      if ((contextPrompt + prompt).length > 100000) throw new Error("Tổng prompt, phong cách và tài liệu ngữ cảnh vượt quá 100.000 ký tự. Hãy rút gọn tài liệu trước khi tạo.");
      const request: Job["request"] = { directory: props.context.directory, ...getNodeModelIdentity(model), prompt: contextPrompt + prompt, outputDirectory: `assets/${props.kind}Studio`, other: JSON.parse(JSON.stringify(draft.other)) };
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
      requests.push({ id: crypto.randomUUID(), createdAt: Date.now(), prompt, modelLabel: `${model.providerLabel} · ${model.label}`, state: "notSubmitted", request, results: [], contextSnapshot: { style: [sharedStyle, draft.style].filter(Boolean).join("\n\n"), references: JSON.parse(JSON.stringify(references.value)) } });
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
          const job = jobsById.value.get(status.taskId);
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
async function addFiles(files: File[]) { if (busy.value || !ready.value) return; busy.value = true; try { for (const file of files) { if (!/^(image|video)\//.test(getMediaMimeType(file)) && !/\.txt$/i.test(file.name)) throw new Error("Chỉ nhận ảnh, video và tệp .txt."); if (/\.txt$/i.test(file.name) && file.size > 100000) throw new Error("Tài liệu văn bản tham chiếu tối đa 100 KB."); const reference = await props.context.upload(file); if (!draft.references.some(item => item.path === reference.path)) draft.references.push(reference); } await save(); } catch (cause) { error.value = message(cause); } finally { busy.value = false; } }
async function chooseFiles(event: Event) { const input = event.target as HTMLInputElement; await addFiles([...input.files ?? []]); input.value = ""; }
async function dropFiles(event: DragEvent) { if (!event.dataTransfer?.files.length) return; event.preventDefault(); await addFiles([...event.dataTransfer.files]); }
async function addAssets(multiple: boolean) {
  const items = await props.context.pickAssets("image/*,video/*,text/plain", multiple);
  if (disposed || !items.length) return [];
  for (const item of items) if (!references.value.some(ref => ref.path === item.path)) draft.references.push(item);
  await save();
  return items;
}
async function pickAssets() { try { await addAssets(true); } catch (cause) { error.value = message(cause); } }
async function selectPromptAsset() {
  const [item] = await addAssets(false);
  return item && referenceByPath.value.get(item.path);
}
async function attachCharacter(image: StudioReference) {
  if (!hasCharacterLibrary.value || disposed || busy.value || !ready.value) return;
  if (!references.value.some(item => image.path === item.path)) {
    draft.references.push(image);
    await save();
  }
  return referenceByPath.value.get(image.path);
}
async function pickCharacter() {
  try {
    const image = await characterLibrary?.pick();
    if (image) await attachCharacter(image);
  } catch (cause) { error.value = message(cause); }
}
function saveCharacterResult() {
  const result = currentResult.value;
  if (result && hasCharacterLibrary.value) characterLibrary?.save([{ ...result, label: "Ảnh kết quả" }]);
}
async function rewrite() {
  if (busy.value || !draft.textModel) return;
  busy.value = true; writerError.value = "";
  try {
    textModels.value = await props.context.ai.getModels(lifetime.signal, true);
    const model = selectedTextModel.value;
    if (!model) throw new Error("Mô hình đã chọn không còn khả dụng. Hãy chọn lại trong Cài đặt AI văn bản.");
    syncDraftPrompt();
    validatePromptReferences(draft.prompt);
    const prompt = await documentPrompt(draft.prompt);
    const instructions = `${draft.instructions}\nGiữ nguyên các mã tham chiếu dạng {{ref N}} hoặc {{doc N}} khi nhắc đến tệp tương ứng.`;
    if (prompt.length + instructions.length > 100000) throw new Error("Prompt và tài liệu vượt quá 100.000 ký tự. Hãy rút gọn trước khi viết lại.");
    textMemory.set(modelKey(model));
    const result = await props.context.ai.generate({ ...getNodeModelIdentity(model), directory: props.context.directory, systemPrompt: instructions, prompt, references: references.value.filter(item => /^(image|video)\//.test(item.mimeType)).map(item => ({ dataType: item.mimeType.startsWith("image/") ? "IMAGE" as const : "VIDEO" as const, value: { url: item.path, mimeType: item.mimeType } })), signal: lifetime.signal });
    if (!result.text.trim()) throw new Error("AI chưa trả về prompt. Nội dung gốc được giữ nguyên.");
    setWriterResult(result.text);
  } catch (cause) { writerError.value = message(cause, "text"); } finally { busy.value = false; }
}
async function applyWriter() {
  if (!writerResult.value.trim() || busy.value) return;
  try {
    const prompt = resolvedPrompt(writerModel.value);
    validatePromptReferences(prompt);
    setDraftPrompt(prompt); stashPrompt();
    await save(); writerVisible.value = false;
  } catch (cause) { writerError.value = message(cause, "text"); }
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
  .studioBody {
    flex: 1; min-height: 0; display: grid; gap: 14px;
    --historyWidth: clamp(190px, 18cqw, 240px);
    grid-template-columns: var(--historyWidth) minmax(0, 1fr) clamp(275px, 24cqw, 325px);
    grid-template-areas: "history workspace settings";
    &.settingsClosed { grid-template-columns: var(--historyWidth) minmax(0, 1fr); grid-template-areas: "history workspace"; }
  }
  .studioSettings { grid-area: settings; min-height: 0; overflow: auto; border: 1px solid var(--el-border-color-light); border-radius: var(--studioRadius); background: var(--el-bg-color-overlay); scrollbar-gutter: stable; }
  .settingsSection { padding: 16px; border-bottom: 1px solid var(--el-border-color-lighter); &:last-child { border-bottom: 0; } h2 { margin: 0; font-size: 13px; font-weight: 650; } > summary { cursor: pointer; font-size: 12px; font-weight: 650; } :deep(.el-checkbox) { max-width: 100%; height: auto; margin-top: 12px; .el-checkbox__label { white-space: normal; font-size: 12px; } } }
  .settingsTabs { display: flex; position: sticky; top: 0; z-index: 2; gap: 3px; padding: 10px; background: var(--el-bg-color-overlay); border-bottom: 1px solid var(--el-border-color-lighter); button { flex: 1; border: 0; padding: 9px 5px; border-radius: 8px; font: inherit; font-size: 12px; cursor: pointer; color: var(--el-text-color-secondary); background: transparent; &.active { color: var(--el-color-primary); background: var(--el-color-primary-light-9); font-weight: 600; } small { margin-left: 3px; } } }
  .contextSection :deep(.stylePicker) { margin-top: 14px; }
  .contextNote { display: flex; align-items: flex-start; gap: 8px; background: var(--el-fill-color-light); border-radius: 10px; padding: 12px; margin-top: 18px; color: var(--el-text-color-secondary); svg { flex-shrink: 0; } p { margin: 0; font-size: 11px; line-height: 1.7; } }
  .studioHistory {
    grid-area: history; min-width: 0; min-height: 0; padding: 14px; border: 1px solid var(--el-border-color-light);
    border-radius: var(--studioRadius); background: var(--el-bg-color-overlay); display: flex; flex-direction: column; gap: 12px;
    h2 { display: flex; align-items: center; gap: 7px; font-size: 14px; margin: 0; }
  }
  .historyToolbar { display: grid; gap: 6px; color: var(--el-text-color-secondary); font-size: 12px; }
  .historyEmpty { margin: 0; padding: 18px 0; color: var(--el-text-color-secondary); font-size: 13px; text-align: center; }
  .taskList { display: grid; align-content: start; gap: 6px; min-height: 0; overflow: auto; }
  .taskRow {
    display: grid; gap: 8px; min-width: 0; padding: 10px; text-align: start; border: 1px solid transparent; border-radius: 9px;
    background: var(--el-fill-color-extra-light); color: var(--el-text-color-primary); font: inherit; cursor: pointer;
    &:hover { background: var(--el-fill-color-light); }
    &.selected { border-color: var(--el-color-primary-light-5); background: var(--el-color-primary-light-9); }
    &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
  }
  .taskDescription {
    display: grid; gap: 4px; min-width: 0;
    strong { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; font-size: 13px; line-height: 1.35; }
    small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--el-text-color-secondary); font-size: 11px; }
  }
  .taskMeta { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 8px; time { font-size: 11px; color: var(--el-text-color-secondary); } }
  .composerSummary { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; min-width: 0; max-width: 100%; color: var(--el-text-color-secondary); font-size: 11px; span { display: flex; align-items: center; gap: 4px; overflow-wrap: anywhere; border-radius: 6px; padding: 4px 6px; background: var(--el-fill-color-light); } }
  .referencePanel { padding: 16px; h2 { font-size: 13px; margin: 0; } .referenceArea { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; margin: 14px 0; } .referenceItem { width: auto; min-width: 0; } .referenceAdd { min-height: 110px; } .referenceOrder { display: flex; justify-content: center; .el-button { margin: 0; } } }
  .sectionHeading { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .fieldLabel { display: grid; gap: 7px; margin: 14px 0 0; font-size: 12px; font-weight: 600; .el-select,.el-input-number { width: 100%; } }
  .fieldHint { margin: 10px 0 0; color: var(--el-text-color-secondary); font-size: 11px; line-height: 1.6; overflow-wrap: anywhere; }
  .studioOptions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 10px; }
  .videoOptions > :last-child { grid-column: 1 / -1; }
  .fieldLabel { min-width: 0; }
  .providerOptions { margin-top: 16px; font-size: 12px; > summary { cursor: pointer; font-weight: 600; } }
  .outputNotice { margin: 10px 0 0; padding: 8px 10px; border-radius: 8px; background: var(--el-fill-color-light); color: var(--el-text-color-regular); font-size: 12px; line-height: 1.5; }
  .settingsPanelHeading { display: none; padding: 10px 14px 0; align-items: center; justify-content: space-between; gap: 8px; h2 { margin: 0; font-size: 14px; } }
  .studioWorkspace { grid-area: workspace; min-width: 0; min-height: 0; display: grid; grid-template-rows: minmax(0,1fr) auto; gap: 12px; }
  .studioStage { min-width: 0; min-height: 0; display: flex; flex-direction: column; border: 1px solid var(--el-border-color-light); border-radius: var(--studioRadius); background: var(--el-bg-color-overlay); overflow: auto; }
  .stageHeader { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--el-border-color-lighter); font-size: 11px; color: var(--el-text-color-secondary); }
  .resultHeading { display: flex; align-items: center; gap: 8px; min-width: 0; > span { overflow-wrap: anywhere; } }
  .stageMedia {
    display: grid; flex: 1; place-items: center; min-height: 140px; padding: 12px 16px;
    background: var(--el-fill-color-light);
    :deep(.studioPreview) { width: 100%; }
  }
  .resultPlaceholder { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 140px; padding: 20px; color: var(--el-text-color-secondary); text-align: center; h2 { margin: 0; font-size: 17px; color: var(--el-text-color-primary); } p { max-width: 600px; margin: 0; font-size: 12px; line-height: 1.7; white-space: pre-wrap; overflow-wrap: anywhere; } }
  .emptyStage { min-height: 195px; background: var(--el-fill-color-extra-light); }
  .emptyMark { display: grid; place-items: center; padding: 18px; border-radius: 22px; background: var(--el-bg-color-overlay); color: var(--el-color-primary); margin-bottom: 6px; }
  .stageDetails { padding: 12px 16px; display: grid; gap: 9px; border-top: 1px solid var(--el-border-color-lighter); > small { color: var(--el-text-color-secondary); font-size: 11px; } details { max-height: 160px; overflow: auto; font-size: 12px; } summary { cursor: pointer; overflow-wrap: anywhere; } .jobSummary { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } }
  .jobPrompt,.incomingText { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; line-height: 1.6; }
  .studioError { color: var(--el-color-danger); white-space: pre-wrap; font-size: 12px; margin: 0; }
  .studioComposer { min-width: 0; max-height: 50dvh; overflow: auto; padding: 12px 14px; border: 1px solid var(--el-border-color); border-radius: var(--studioRadius); background: var(--el-bg-color-overlay); box-shadow: 0 6px 24px #00000006; }
  .composerToolbar { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 10px; > .fieldHint { margin: 0; max-width: 36%; text-align: end; } }
  .promptLabel { display: flex; justify-content: space-between; gap: 8px; font-size: 11px; font-weight: 600; margin-bottom: 6px; small { color: var(--el-text-color-secondary); font: inherit; font-weight: 400; } }
  .studioComposer :deep(.promptInputWrap) { margin: 0; }
  .composerFooter { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; }
  .createButton { min-width: 125px; height: 38px; font-weight: 650; }
  .studioEstimate { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; color: var(--el-text-color-secondary); font-size: 11px; small { flex-basis: 100%; line-height: 1.5; } }
  .referenceArea { .referenceItem { position: relative; padding: 8px; border: 1px solid var(--el-border-color-lighter); border-radius: 10px; small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 6px; font-size: 11px; } > .el-button { position: absolute; top: 3px; right: 3px; } } .referenceAdd { display: grid; place-content: center; justify-items: center; gap: 6px; width: 100%; color: var(--el-text-color-secondary); border: 1px dashed var(--el-border-color); border-radius: 10px; background: var(--el-bg-color-overlay); cursor: pointer; font: inherit; font-size: 11px; &:disabled { opacity: .6; } } }
  .referenceActions { small { font-size: 10px; color: var(--el-text-color-secondary); } }
  .promptTransfer { padding: 10px; margin-bottom: 10px; border: 1px solid var(--el-color-primary-light-7); border-radius: 9px; font-size: 12px; details { max-height: 120px; overflow: auto; margin: 8px 0; } }
  .draftVersion { display: grid; gap: 6px; margin-top: 10px; font-size: 11px; .incomingText { max-height: 150px; overflow: auto; } }
  .spinning { animation: studioSpin 1.2s linear infinite; }
}
.fieldLabel { display: grid; gap: 7px; margin: 14px 0 8px; font-size: 12px; font-weight: 600; .el-select { width: 100%; } }
.writerIntro { margin: 0 0 14px; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.7; }
.studioWriterDialog { display: flex; flex-direction: column; max-height: calc(100dvh - 48px); margin: 24px auto; :deep(.el-dialog__body) { overflow: auto; min-height: 0; } }
.writerModelRow { display: flex; align-items: end; gap: 8px; margin-bottom: 16px; .fieldLabel { flex: 1; min-width: 0; margin: 0; } .el-button { margin: 0; } }
.writerColumns { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 20px; margin: 18px 0; h3 { margin: 0 0 10px; font-size: 13px; } .writerOriginal { max-height: 150px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; padding: 12px; background: var(--el-fill-color-light); border-radius: 10px; font-size: 12px; line-height: 1.7; } }
.writerColumns :deep(.promptInputWrap) { margin: 0; }
@container (max-width: 1080px) {
  .mediaStudio .studioBody,
  .mediaStudio .studioBody.settingsClosed {
    grid-template-columns: minmax(150px, 195px) minmax(0, 1fr);
    grid-template-areas: "history workspace" "settings settings";
    grid-auto-rows: max-content;
    overflow: auto;
    align-content: start;
  }
  .mediaStudio .studioWorkspace { grid-template-rows: auto auto; }
  .mediaStudio .studioSettings { overflow: visible; }
  .mediaStudio .settingsPanelHeading { display: flex; }
  .mediaStudio .studioHistory .taskList { max-height: 32rem; }
  .mediaStudio .studioComposer { max-height: none; }
}
@container (max-width: 620px) {
  .mediaStudio .studioBody,
  .mediaStudio .studioBody.settingsClosed {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "workspace" "settings" "history";
    gap: 10px;
  }
  .mediaStudio .studioHeader { flex-wrap: wrap; }
  .mediaStudio .studioTitle h1 { font-size: 19px; }
  .mediaStudio .studioMark { width: 36px; height: 36px; }
  .mediaStudio .studioHistory .taskList { max-height: 20rem; }
  .mediaStudio .stageMedia { padding-inline: 10px; }
  .mediaStudio .emptyStage { min-height: 165px; padding: 14px; }
  .mediaStudio .composerFooter { align-items: end; flex-wrap: wrap; }
  .mediaStudio .createButton { flex: 1; }
}
@media (max-width: 1100px) {
  .mediaStudio:not(.embeddedStudio) { flex: none; height: auto; min-height: 0; overflow: visible; }
  .mediaStudio:not(.embeddedStudio) .studioBody { overflow: visible; }
}
@media (max-width: 680px) { .writerColumns { grid-template-columns: minmax(0,1fr); gap: 12px; } .writerModelRow { flex-wrap: wrap; .fieldLabel { flex-basis: 100%; } } }
@media (prefers-reduced-motion: reduce) { .mediaStudio .spinning { animation: none; } }
@keyframes studioSpin { to { transform: rotate(360deg); } }
</style>
