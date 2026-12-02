<template>
  <button type="button" class="btn" @click="open">Cài đặt các bước</button>
  <dialog ref="dialog" class="workflowDialog" aria-labelledby="workflowTitle" @cancel="blockCancel">
    <header class="workflowHeader">
      <h2 id="workflowTitle">Cài đặt các bước</h2>
      <button type="button" class="btn" :disabled="saving" @click="dialog?.close()">Đóng</button>
    </header>

    <p v-if="error" role="alert" class="workflowError">{{ error }}</p>
    <p v-if="success" role="status">{{ success }}</p>
    <p v-if="loading" role="status">Đang đọc cài đặt…</p>

    <form v-else-if="settings" class="workflowForm" @submit.prevent="save">
      <section class="workflowSection">
        <h3>Tài liệu phong cách</h3>
        <p>Huobao gửi nguyên văn nội dung trước prompt trong mỗi tác vụ. Cài đặt áp dụng cho phim này.</p>
        <p v-if="settings.preset">Phong cách đã chọn trong phim cũng được gửi.</p>
        <label for="workflowFile">Chọn tệp .txt hoặc .md</label>
        <input id="workflowFile" type="file" accept=".txt,.md,text/plain,text/markdown" :disabled="saving" @change="selectFile" />
        <div v-if="settings.style">
          <details>
            <summary>{{ settings.style.name }} · {{ settings.style.text.length }} ký tự</summary>
            <pre class="documentPreview">{{ settings.style.text }}</pre>
          </details>
          <button type="button" class="btn" :disabled="saving" @click="settings.style = null">Bỏ tệp đã chọn</button>
        </div>
      </section>

      <section v-for="step in steps" :key="step.id" class="workflowSection">
        <h3>{{ step.label }}</h3>
        <label :for="`workflow-${step.id}`">Hướng dẫn riêng</label>
        <textarea :id="`workflow-${step.id}`" v-model="settings[step.id]" :placeholder="settings.defaults[step.id]" :disabled="saving" maxlength="4000" rows="3" />
        <details>
          <summary>Xem hướng dẫn mặc định</summary>
          <p>{{ settings.defaults[step.id] }}</p>
        </details>
        <button v-if="settings[step.id]" type="button" class="btn" :disabled="saving" @click="settings[step.id] = ''">Dùng mặc định</button>
      </section>

      <footer class="workflowFooter">
        <button class="btn btn-primary" type="submit" :disabled="saving">{{ saving ? 'Đang lưu…' : 'Lưu cài đặt' }}</button>
      </footer>
    </form>
  </dialog>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { api } from '~/composables/useApi'

const props = defineProps<{ dramaId: number }>()
const steps = [
  { id: 'rewrite', label: '1. Viết lại prompt' },
  { id: 'image', label: '2. Tạo ảnh' },
  { id: 'video', label: '3. Tạo video' },
] as const
type Step = typeof steps[number]['id']
type StoredSettings = Record<Step, string> & { style: { name: string, text: string } | null }
type Settings = StoredSettings & { defaults: Record<Step, string>, preset: string, textLimit: number, revision: string | null }
const dialog = ref<HTMLDialogElement>()
const settings = ref<Settings>()
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const success = ref('')
const path = () => `/workflow-settings/${props.dramaId}`

async function open() {
  if (dialog.value?.open) return
  error.value = ''
  success.value = ''
  loading.value = true
  settings.value = undefined
  dialog.value?.showModal()
  try {
    settings.value = await api.get<Settings>(path())
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Không đọc được cài đặt.'
  } finally {
    loading.value = false
  }
}

async function selectFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const draft = settings.value
  if (!file || !draft) return
  error.value = ''
  success.value = ''
  try {
    if (!/\.(txt|md)$/i.test(file.name) || file.size > draft.textLimit * 4) throw new Error('Chọn tệp .txt hoặc .md trong giới hạn hiển thị.')
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    if (!text.trim() || text.length > draft.textLimit || text.includes('\0')) {
      throw new Error(`Tệp cần có nội dung và tối đa ${draft.textLimit.toLocaleString('vi-VN')} ký tự.`)
    }
    if (settings.value === draft) draft.style = { name: file.name, text }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Không đọc được tệp.'
  }
}

function blockCancel(event: Event) {
  if (saving.value) event.preventDefault()
}

async function save() {
  if (!settings.value || saving.value) return
  saving.value = true
  error.value = ''
  success.value = ''
  try {
    const { style, rewrite, image, video, revision } = settings.value
    const saved = await api.put<StoredSettings & { revision: string }>(path(), { style, rewrite, image, video, revision })
    settings.value = { ...settings.value, ...saved }
    success.value = 'Đã lưu. Cài đặt được dùng từ lần gửi tiếp theo.'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Không lưu được cài đặt.'
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.workflowDialog {
  width: min(680px, calc(100vw - 32px));
  max-height: min(86vh, 900px);
  padding: 20px;
  border: 1px solid var(--border, #666);
  border-radius: 12px;
  background: var(--bg, Canvas);
  color: var(--text, CanvasText);
}
.workflowDialog::backdrop { background: #0008; }
.workflowHeader, .workflowFooter { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.workflowFooter { justify-content: flex-end; }
.workflowForm, .workflowSection { display: grid; gap: 10px; }
.workflowSection { padding: 12px 0; border-bottom: 1px solid var(--border, #666); }
.workflowSection h3, .workflowSection p { margin: 0; }
.workflowSection .btn { justify-self: start; }
.workflowSection textarea, .documentPreview { white-space: pre-wrap; overflow-wrap: anywhere; }
.workflowSection textarea { width: 100%; padding: 8px; color: inherit; background: transparent; border: 1px solid var(--border, #666); border-radius: 6px; }
.documentPreview { max-height: 150px; overflow: auto; }
.workflowError { color: var(--danger, #d94848); }
</style>
