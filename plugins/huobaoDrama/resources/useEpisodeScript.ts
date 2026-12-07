import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { episodeAPI } from './useApi'
import { toastError } from './useToast'

type ScriptFields = { content: string; script_content: string }
type Episode = Partial<ScriptFields> & { id: number; scriptContent?: string }

export function useEpisodeScript(episode: Ref<Episode | null>) {
  const epId = computed(() => episode.value?.id || 0)
  const rawContent = computed(() => episode.value?.content ?? '')
  const scriptContent = computed(() => episode.value?.script_content ?? episode.value?.scriptContent ?? '')
  const localRaw = ref('')
  const localScript = ref('')
  const savingScript = ref(false)
  const lifecycle = new AbortController()
  onScopeDispose(() => lifecycle.abort())
  let revision = 0
  const draftKey = (id: number) => `huobao:scriptDraft:v1:${id}`

  watch([epId, rawContent, scriptContent], ([id, raw, script], [oldId, oldRaw, oldScript]) => {
    if (id !== oldId) {
      localRaw.value = raw
      localScript.value = script
      try {
        const draft = JSON.parse(sessionStorage.getItem(draftKey(id)) ?? 'null')
        if (typeof draft?.content === 'string') localRaw.value = draft.content
        if (typeof draft?.script_content === 'string') localScript.value = draft.script_content
      } catch { /* Editing still works if browser storage is unavailable. */ }
      return
    }
    if (localRaw.value === oldRaw) localRaw.value = raw
    if (localScript.value === oldScript) localScript.value = script
  }, { flush: 'sync' })

  watch([localRaw, localScript, rawContent, scriptContent], () => {
    if (!epId.value) return
    const draft: Partial<ScriptFields> = {}
    if (localRaw.value !== rawContent.value) draft.content = localRaw.value
    if (localScript.value !== scriptContent.value) draft.script_content = localScript.value
    try {
      if (Object.keys(draft).length) sessionStorage.setItem(draftKey(epId.value), JSON.stringify(draft))
      else sessionStorage.removeItem(draftKey(epId.value))
    } catch { /* The current editor still retains the input. */ }
  }, { flush: 'post' })

  async function saveScript(fields: Partial<ScriptFields>) {
    const id = epId.value
    if (!id || savingScript.value) return false
    savingScript.value = true
    revision++
    try {
      const signal = AbortSignal.any([lifecycle.signal, AbortSignal.timeout(20000)])
      await episodeAPI.update(id, fields, signal)
      if (signal.aborted || !episode.value || epId.value !== id) return false
      episode.value = { ...episode.value, ...fields }
      return true
    } catch (error) {
      if (!lifecycle.signal.aborted) toastError(error, { fallback: 'episode.script.saveFailed' })
      return false
    } finally {
      revision++
      savingScript.value = false
    }
  }

  return { epId, rawContent, scriptContent, localRaw, localScript, savingScript, saveScript, scriptRevision: () => revision }
}
