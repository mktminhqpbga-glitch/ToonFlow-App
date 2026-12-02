<template>
  <section class="card macFlowUpdates">
    <h3>Cập nhật bản tích hợp MacFlow</h3>
    <p>Kiểm tra bản phát hành MacFlow kèm Huobao và các chỉnh sửa tích hợp.</p>
    <p v-if="state">Bản đang chạy {{ state.currentVersion || state.current.slice(0, 8) }}<span v-if="state.latestVersion"> · Bản mới nhất {{ state.latestVersion }}</span></p>
    <p v-if="state?.sourceBranch">Nhánh theo dõi {{ state.sourceBranch }}</p>
    <p v-if="state?.latest && state.latest !== state.current">Bản sửa {{ state.latest.slice(0, 12) }} · {{ state.commitsBehind || 0 }} commit mới</p>
    <p v-if="state?.releaseNotes && state.latestVersion !== state.currentVersion">{{ state.releaseNotes }}</p>
    <div class="updateActions">
      <button type="button" :disabled="busy || !state" @click="update('check')">Kiểm tra bản tích hợp</button>
      <button v-if="state?.latest && state.latest !== state.current" type="button" :disabled="busy" @click="update('install')">Tải và áp dụng bản tích hợp</button>
    </div>
    <p role="status">{{ issue || state?.disabledReason || state?.message || phaseMessage }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
type State = { current: string; latest?: string; currentVersion?: string; latestVersion?: string; releaseNotes?: string; phase: string; message?: string; sourceBranch?: string; commitsBehind?: number; disabledReason?: string }
const state = ref<State | null>(null)
const issue = ref('')
const pending = ref(false)
const busy = computed(() => !!state.value?.disabledReason || pending.value || ['checking', 'building', 'waiting', 'restarting'].includes(state.value?.phase ?? ''))
const phaseMessage = computed(() => ({ checking: 'Đang kiểm tra phiên bản…', building: 'Đang tải và dựng bản tích hợp…', waiting: 'Đang chờ công việc hoàn tất…', restarting: 'Đang khởi động lại MacFlow và Huobao…', idle: state.value?.latest === state.value?.current ? 'Đang dùng bản mới nhất.' : '' } as Record<string, string>)[state.value?.phase ?? ''] || '')
let timer: ReturnType<typeof setInterval> | undefined
let refreshing = false
let disposed = false
async function refresh() {
  if (refreshing) return
  refreshing = true
  try {
    const response = await fetch('/api/macFlowUpdate', { signal: AbortSignal.timeout(4000), cache: 'no-store' })
    if (!response.ok) throw new Error('Chưa kết nối được bộ cập nhật MacFlow.')
    const result = await response.json()
    if (disposed) return
    if (!result.data) { issue.value = 'Mở MacFlow bằng bun run start:managed để dùng bộ cập nhật.'; return }
    if (state.value && state.value.current !== result.data.current) { window.location.reload(); return }
    state.value = result.data
    issue.value = ''
  } catch {
    if (!disposed && state.value?.phase !== 'restarting') issue.value = 'Chưa kết nối được bộ cập nhật MacFlow. Hãy thử lại.'
  } finally { refreshing = false }
}
async function update(type: 'check' | 'install') {
  if (busy.value) return
  pending.value = true
  issue.value = ''
  try {
    const response = await fetch('/api/macFlowUpdate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type }), signal: AbortSignal.timeout(8000) })
    if (!response.ok) throw new Error((await response.json()).message || 'Chưa thực hiện được cập nhật.')
    await refresh()
  } catch (error) { issue.value = error instanceof Error ? error.message : 'Chưa thực hiện được cập nhật.' }
  finally { pending.value = false }
}
onMounted(() => { void refresh(); timer = setInterval(() => void refresh(), 5000) })
onUnmounted(() => { disposed = true; clearInterval(timer) })
</script>

<style scoped>
.macFlowUpdates { display: grid; gap: 10px; margin-bottom: 16px; padding: 20px; }
.macFlowUpdates h3, .macFlowUpdates p { margin: 0; }
.updateActions { display: flex; flex-wrap: wrap; gap: 10px; }
.updateActions button { padding: 8px 12px; cursor: pointer; }
.updateActions button:disabled { cursor: wait; opacity: .6; }
</style>
