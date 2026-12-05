<template>
  <div class="stylePicker">
    <div class="styleChoice"><el-select :modelValue="modelValue || ''" :loading="loading" :disabled="disabled" filterable placeholder="Không dùng phong cách chung" @update:modelValue="selectStyle"><el-option label="Không dùng phong cách chung" value="" /><el-option v-for="item in items" :key="item.id" :value="item.id" :label="item.name" /></el-select><el-button :disabled="disabled" :icon="IconBooks" aria-label="Mở kho phong cách dùng chung" title="Kho phong cách" @click="openLibrary" /></div>
    <p v-if="selected" class="styleHint">{{ selected.name }} · Dùng chung với Huobao và hai xưởng.</p>
    <p v-else class="styleHint">Chọn từ kho hoặc lưu tài liệu phong cách của bạn.</p>
    <p v-if="error" class="styleError" role="alert">{{ error }}</p>
    <details class="styleDetails" :open="!!localText"><summary>Bổ sung riêng cho tác vụ này</summary><el-input :modelValue="localText || ''" type="textarea" :rows="3" :disabled="disabled" placeholder="Mô tả bổ sung; luôn được gửi cùng phong cách chung…" @update:modelValue="value => emit('update:localText', value)" @change="emit('change')" /><el-button v-if="localText?.trim()" text size="small" :disabled="disabled" @click="createStyle">Lưu thành phong cách chung</el-button></details>
    <el-dialog v-model="visible" title="Kho phong cách" width="min(860px,95vw)" appendToBody class="styleLibraryDialog">
      <p class="styleIntro">Một kho cho Toonflow, hai xưởng và Huobao. Tài liệu đầy đủ được đọc lại trước mỗi tác vụ.</p>
      <div class="styleToolbar"><el-input v-model="search" placeholder="Tìm phong cách…" clearable /><el-button :loading="loading" :icon="IconRefresh" aria-label="Làm mới kho phong cách" @click="reload" /><el-button type="primary" :icon="IconPlus" @click="createStyle">Thêm phong cách</el-button><el-button @click="styleInput?.click()">Nhập .txt</el-button></div>
      <input ref="styleInput" hidden type="file" accept=".txt,text/plain" @change="importText" />
      <el-alert v-if="error" :title="error" type="error" :closable="false" showIcon />
      <div class="styleGrid"><article v-for="item in filtered" :key="item.id" class="styleCard" :class="{ active: modelValue === item.id }"><h3>{{ item.name }}</h3><p>{{ item.preview }}</p><footer><el-button size="small" type="primary" :plain="modelValue !== item.id" :disabled="saving" @click="choose(item.id)">{{ modelValue === item.id ? 'Đang dùng' : 'Áp dụng' }}</el-button><el-button size="small" :disabled="saving" @click="editStyle(item.id)">Sửa</el-button></footer></article></div>
      <el-empty v-if="!loading && !filtered.length" :description="items.length ? 'Không tìm thấy phong cách phù hợp' : 'Chưa có phong cách chung. Thêm mới hoặc nhập tài liệu .txt.'" :imageSize="70" />
      <p class="styleHint">Các tệp được lưu trong thư mục styles của kho tài nguyên Toonflow.</p>
    </el-dialog>
    <el-dialog v-model="editorVisible" :title="editing.id ? 'Sửa phong cách chung' : 'Thêm phong cách chung'" width="min(720px,95vw)" appendToBody :closeOnClickModal="false">
      <label class="styleField">Tên phong cách<el-input v-model="editing.name" :maxlength="160" :disabled="saving" /></label><label class="styleField">Tài liệu phong cách<el-input v-model="editing.text" type="textarea" :rows="10" :disabled="saving" placeholder="Màu sắc, chất liệu, tạo hình, ánh sáng, bố cục và các quy tắc cần giữ nhất quán…" /></label>
      <p class="styleHint">{{ editingBytes.toLocaleString('vi-VN') }} / 100.000 byte. Sửa phong cách chung sẽ áp dụng cho những tác vụ mới dùng phong cách này.</p>
      <el-alert v-if="editorError" :title="editorError" type="error" :closable="false" showIcon />
      <template #footer><el-button :disabled="saving" @click="editorVisible = false">Hủy</el-button><el-button type="primary" :loading="saving" :disabled="!editing.name.trim() || !editing.text.trim()" @click="saveStyle">Lưu và sử dụng</el-button></template>
    </el-dialog>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import { ElAlert, ElButton, ElDialog, ElEmpty, ElInput, ElOption, ElSelect } from "element-plus";
import { IconBooks, IconPlus, IconRefresh } from "@tabler/icons-vue";
import type { StudioContext, StudioStyle, StudioStyleSummary } from "../studioContext";
const props = defineProps<{ context: StudioContext; plugin: string; modelValue?: string; localText?: string; disabled?: boolean }>();
const emit = defineEmits<{ "update:modelValue": [value: string]; "update:localText": [value: string]; change: []; saved: [style: StudioStyle] }>();
const items = ref<StudioStyleSummary[]>([]);
const selected = computed(() => items.value.find(item => item.id === props.modelValue));
const search = ref("");
const filtered = computed(() => items.value.filter(item => `${item.name} ${item.preview}`.toLocaleLowerCase("vi").includes(search.value.toLocaleLowerCase("vi"))));
const visible = ref(false); const editorVisible = ref(false); const loading = ref(false); const saving = ref(false); const error = ref(""); const editorError = ref("");
const editing = reactive({ id: "", name: "", text: "", revision: "" });
const editingBytes = computed(() => new TextEncoder().encode(editing.text).length);
const styleInput = ref<HTMLInputElement>();
function message(cause: unknown) { return (cause as { response?: { data?: { message?: string } } })?.response?.data?.message || (cause instanceof Error ? cause.message : "Không đọc được kho phong cách."); }
async function reload() { loading.value = true; error.value = ""; try { items.value = await props.context.action(props.plugin, "styleList") as StudioStyleSummary[]; if (props.modelValue && !selected.value) error.value = "Phong cách đã chọn không còn trong kho. Hãy chọn lại trước khi tạo."; } catch (cause) { error.value = message(cause); } finally { loading.value = false; } }
onMounted(reload);
function stylesChanged() { void reload(); }
window.addEventListener("toonflow:styles-changed", stylesChanged);
onScopeDispose(() => window.removeEventListener("toonflow:styles-changed", stylesChanged));
watch(() => props.modelValue, value => { if (value && !items.value.some(item => item.id === value)) void reload(); });
async function openLibrary() { visible.value = true; await reload(); }
function selectStyle(id: string) { emit("update:modelValue", id); emit("change"); }
async function choose(id: string) { selectStyle(id); visible.value = false; }
function createStyle() { Object.assign(editing, { id: "", name: "", text: props.localText || "", revision: "" }); editorError.value = ""; editorVisible.value = true; }
async function editStyle(id: string) { try { const value = await props.context.action(props.plugin, "styleRead", { id }) as StudioStyle; Object.assign(editing, value); editorError.value = ""; editorVisible.value = true; } catch (cause) { error.value = message(cause); } }
async function importText(event: Event) { const input = event.target as HTMLInputElement; const file = input.files?.[0]; input.value = ""; if (!file) return; if (file.size > 100000) { error.value = "Tài liệu phong cách tối đa 100 KB."; return; } try { const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); createStyle(); editing.name = file.name.replace(/\.txt$/i, "").slice(0, 160); editing.text = text; } catch { error.value = "Tệp không phải văn bản UTF-8 hợp lệ. Hãy chuyển sang UTF-8 trước khi nhập."; } }
async function saveStyle() { saving.value = true; editorError.value = ""; try { const value = await props.context.action(props.plugin, "styleSave", { ...(editing.id ? { id: editing.id, revision: editing.revision } : {}), name: editing.name, text: editing.text }) as StudioStyle; emit("update:modelValue", value.id); if (!editing.id && props.localText === editing.text) emit("update:localText", ""); emit("saved", value); emit("change"); editorVisible.value = false; window.dispatchEvent(new Event("toonflow:styles-changed")); } catch (cause) { editorError.value = message(cause); } finally { saving.value = false; } }
</script>
<style scoped lang="scss">
.stylePicker { min-width: 0; .styleChoice { display: flex; gap: 6px; .el-select { flex: 1; min-width: 0; } } .styleDetails { margin-top: 10px; summary { cursor: pointer; font-size: 12px; color: var(--el-text-color-secondary); margin-bottom: 8px; } } }
.styleHint,.styleIntro { color: var(--el-text-color-secondary); font-size: 12px; line-height: 1.7; margin: 8px 0; }
.styleError { color: var(--el-color-danger); font-size: 12px; line-height: 1.6; }
.styleToolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 16px 0; .el-input { flex: 1; min-width: 160px; } .el-button { margin: 0; } }
.styleGrid { display: grid; grid-template-columns: repeat(auto-fill,minmax(220px,1fr)); gap: 12px; max-height: 48dvh; overflow: auto; margin-top: 14px; .styleCard { border: 1px solid var(--el-border-color); border-radius: 12px; padding: 16px; &.active { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); } h3 { font-size: 14px; margin: 0 0 8px; } p { font-size: 12px; line-height: 1.7; color: var(--el-text-color-secondary); white-space: pre-wrap; overflow-wrap: anywhere; height: 80px; overflow: hidden; } footer { display: flex; gap: 6px; .el-button { margin: 0; } } } }
.styleField { display: grid; gap: 8px; margin: 14px 0; font-size: 13px; }
</style>
