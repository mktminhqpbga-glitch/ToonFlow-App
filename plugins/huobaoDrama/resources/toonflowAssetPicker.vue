<template>
  <dialog ref="dialog" class="toonflowAssetPicker" aria-labelledby="toonflowAssetTitle" @cancel.prevent="finishToonflowFile()">
    <h2 id="toonflowAssetTitle">Chọn tài nguyên tham chiếu</h2>
    <p>Ảnh và video từ kho Toonflow có thể dùng ngay cho nhân vật, bối cảnh, đạo cụ và phân cảnh.</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <input ref="input" hidden type="file" :accept="assetPickerRequest?.accept" @change="localFile" />
    <div><button class="btn" :disabled="busy" @click="input?.click()">Chọn tệp trên máy</button><button class="btn btn-primary" :disabled="busy" @click="libraryFile">Chọn từ kho Toonflow</button><button class="btn" :disabled="busy" @click="finishToonflowFile()">Hủy</button></div>
  </dialog>
</template>
<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { assetPickerRequest, chooseFromToonflow, finishToonflowFile } from '~/composables/useToonflowAssetPicker'
const dialog = ref<HTMLDialogElement>()
const input = ref<HTMLInputElement>()
const busy = ref(false)
const error = ref('')
watch(assetPickerRequest, async value => { error.value = ''; await nextTick(); if (value && !dialog.value?.open) dialog.value?.showModal(); else if (!value) dialog.value?.close() })
function localFile(event: Event) { const target = event.target as HTMLInputElement; const file = target.files?.[0]; if (file) finishToonflowFile(file); target.value = '' }
async function libraryFile() { busy.value = true; try { const file = await chooseFromToonflow(); if (file) finishToonflowFile(file) } catch (cause) { error.value = cause instanceof Error ? cause.message : 'Không mở được kho Toonflow.' } finally { busy.value = false } }
</script>
<style scoped>
.toonflowAssetPicker { width: min(560px, 90vw); border: 1px solid #64748b; border-radius: 16px; padding: 24px; color: var(--text-primary, #e2e8f0); background: var(--bg-primary, #17212f); }
.toonflowAssetPicker::backdrop { background: #0008; }
.toonflowAssetPicker div { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
.toonflowAssetPicker [role="alert"] { color: #f87171; }
</style>
