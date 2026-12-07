type Replace = (path: string, before: string | RegExp, after: string) => Promise<void>;

export async function patchEpisodeEditing(replace: Replace) {
  async function apply(path: string, rules: [string | RegExp, string][]) {
    for (const [before, after] of rules) await replace(path, before, after);
  }

  await apply('frontend/app/composables/useApi.ts', [
    ['async function req<T = any>(method: string, path: string, body?: any): Promise<T>', 'async function req<T = any>(method: string, path: string, body?: any, signal?: AbortSignal): Promise<T>'],
    ["const opts: RequestInit = { method, headers: { 'Content-Type': 'application/json' } }", "const opts: RequestInit = { method, signal, headers: { 'Content-Type': 'application/json' } }"],
    ["  put: <T = any>(p: string, b?: any) => req<T>('PUT', p, b),", "  put: <T = any>(p: string, b?: any, signal?: AbortSignal) => req<T>('PUT', p, b, signal),"],
    ['  update: (id: number, data: any) => api.put(`/episodes/${id}`, data),', '  update: (id: number, data: any, signal?: AbortSignal) => api.put(`/episodes/${id}`, data, signal),'],
  ])

  await apply('frontend/app/composables/useAgent.ts', [
    ['onDone?: () => void,', 'onDone?: () => void | Promise<void>,'],
    ["      if (cost && typeof cost.cost_usd", "      await onDone?.()\n      if (cost && typeof cost.cost_usd"],
    ["      onDone?.()\n    } catch", "    } catch"],
  ])

  await apply('backend/src/routes/episodes.ts', [
    ["  if (!body.drama_id) return badRequest(c, 'drama_id 必填')", `  const dramaId = typeof body.drama_id === 'number' || (typeof body.drama_id === 'string' && /^\\d+$/.test(body.drama_id))
    ? Number(body.drama_id) : NaN
  if (!Number.isSafeInteger(dramaId) || dramaId <= 0) return badRequest(c, 'drama_id 必填')
  const [drama] = await db.select({ id: schema.dramas.id }).from(schema.dramas)
    .where(and(eq(schema.dramas.id, dramaId), isNull(schema.dramas.deletedAt)))
  if (!drama) return notFound(c, 'DRAMA_NOT_FOUND')`],
    ["eq(schema.episodes.dramaId, body.drama_id)", "eq(schema.episodes.dramaId, dramaId)"],
    ["    dramaId: body.drama_id,", "    dramaId,"],
    ['  await db.update(schema.episodes).set(drizzleUpdates).where(eq(schema.episodes.id, id))\n  return success(c)', `  const [updated] = await db.update(schema.episodes).set(drizzleUpdates)
    .where(and(eq(schema.episodes.id, id), isNull(schema.episodes.deletedAt))).returning({ id: schema.episodes.id })
  if (!updated) return notFound(c, '剧集不存在')
  return success(c)`],
  ])

  await apply('backend/src/agents/tools/script-tools.ts', [
    ["    const checked = applyBannedWords(content)", "    if (!content.trim()) return { error: 'Kịch bản không được để trống.' }\n    const checked = applyBannedWords(content)"],
    ["    await db.update(schema.episodes)\n      .set({ scriptContent: checked.text, updatedAt: now() })\n      .where(eq(schema.episodes.id, episodeId))", `    if (!checked.text.trim()) return { error: 'Kịch bản không được để trống.' }
    const [saved] = await db.update(schema.episodes)
      .set({ scriptContent: checked.text, updatedAt: now() })
      .where(eq(schema.episodes.id, episodeId)).returning({ id: schema.episodes.id })
    if (!saved) return { error: 'Không tìm thấy tập phim.' }
    context?.requestContext?.set('macFlowScriptSaved' as never, true as never)`],
  ])

  await apply('backend/src/routes/agent.ts', [
    ["    logTaskSuccess('Agent', agentType, {", `    if (agentType === 'script_rewriter' && requestContext.get('macFlowScriptSaved' as never) !== true) {
      return c.json({ code: 422, message: 'AI_SCRIPT_NOT_SAVED' }, 422)
    }
    logTaskSuccess('Agent', agentType, {`],
    ["      logTaskSuccess('AgentStream', agentType, {", `      if (agentType === 'script_rewriter' && requestContext.get('macFlowScriptSaved' as never) !== true) {
        await stream.writeSSE({ event: 'error', data: JSON.stringify({ message: 'AI_SCRIPT_NOT_SAVED' }) })
        return
      }
      logTaskSuccess('AgentStream', agentType, {`],
    ["      logTaskError('AgentStream', agentType, { elapsedSeconds: elapsed, error: err?.message })",
    "      const issue = classifyAgentError(err)\n      logTaskError('AgentStream', agentType, { elapsedSeconds: elapsed, status: issue.status, code: issue.code })"],
    ["data: JSON.stringify({ message: err?.message || 'Agent 执行失败' }),", "data: JSON.stringify({ message: issue.code }),"],
    ["import { success, badRequest } from '../utils/response.js'", "import { success, badRequest } from '../utils/response.js'\nimport { classifyAgentError } from '../utils/agentDiagnostics.js'"],
    ["    logTaskError('Agent', agentType, { elapsedSeconds: elapsed, error: err.message })\n    console.error(err.stack || err)\n    return badRequest(c, err.message || 'Agent 执行失败')", `    const issue = classifyAgentError(err)
    logTaskError('Agent', agentType, { elapsedSeconds: elapsed, status: issue.status, code: issue.code })
    return c.json({ code: issue.status, message: issue.code }, issue.status)`],
  ])

  await apply('frontend/app/utils/text-model-selection.ts', [
    ["selectedKey: string) {", "selectedKey: string, requireSelected = false) {"],
    ["  const selected = options.find(option => option.key === selectedKey)\n    ?? options.find(option => option.model === selectedKey) // 兼容旧版存储的裸模型名\n    ?? options[0]", `  const legacy = options.filter(option => option.model === selectedKey)
  const selected = options.find(option => option.key === selectedKey) ?? (legacy.length === 1 ? legacy[0] : undefined)
  if (!selected && selectedKey && requireSelected) throw new Error('AI_MODEL_MISSING')
  const effective = selected ?? options[0]`],
    ["model: selected?.model, configId: selected?.configId", "model: effective?.model, configId: effective?.configId"],
  ])

  await apply('frontend/app/components/ModelSelect.vue', [
    ["const currentLabel = computed(() => currentOption.value?.model || effectiveDefaultLabel.value)", "const currentLabel = computed(() => currentOption.value?.model || (props.modelValue ? 'Mô hình đã lưu không còn khả dụng' : effectiveDefaultLabel.value))"],
  ])

  await apply('frontend/app/views/drama/episode.vue', [
    ['resolveTextModelSelection(textModelOptions.value, chatModel.value)', 'resolveTextModelSelection(textModelOptions.value, chatModel.value, true)'],
    ["pruneStaleModel(chatModel, textModelOptions)", `watch(textModelOptions, opts => {
    if (!chatModel.value || opts.some(o => o.key === chatModel.value)) return
    const legacy = opts.filter(o => o.model === chatModel.value)
    if (legacy.length === 1) chatModel.value = legacy[0].key
  }, { immediate: true }) // Never reset an unavailable model to the default.`],
    ['function batchCharImages() {', 'function batchCharImages() {\n  try { chatModelOverride() } catch (error) { toastError(error); return }'],
    ['function batchSceneImages() {', 'function batchSceneImages() {\n  try { chatModelOverride() } catch (error) { toastError(error); return }'],
    ['function batchPropImages() {', 'function batchPropImages() {\n  try { chatModelOverride() } catch (error) { toastError(error); return }'],
    ["import { useAgent } from '~/composables/useAgent'", "import { useAgent } from '~/composables/useAgent'\nimport { useEpisodeScript } from '~/composables/useEpisodeScript'"],
    [/^const localRaw = ref\(''\), localScript = ref\(''\)\nconst rawContent[^\n]+\nconst scriptContent[^\n]+\nconst epId[^\n]+/m, `const { epId, rawContent, scriptContent, localRaw, localScript, savingScript, saveScript, scriptRevision } = useEpisodeScript(episode)
const scriptAction = ref(false)
const scriptBusy = computed(() => savingScript.value || scriptAction.value || rn.value)`],
    ['@save-raw="saveRaw(); toast.success(t(\'episode.script.saved\'))"', '@save-raw="saveRaw(true)"'],
    ['@save-script="saveScr(); toast.success(t(\'episode.script.saved\'))"', '@save-script="saveScr(true)"'],
    ['@next-step="saveScr(); goMainStage(\'assets\')"', '@next-step="advanceScript"'],
    [':agent-step-label="agentStepLabel"\n        @save-raw', ':agent-step-label="agentStepLabel"\n        :script-busy="scriptBusy"\n        @save-raw'],
    [':disabled="isExtracting(et.key)"', ':disabled="scriptBusy || isExtracting(et.key)"'],
    [':disabled="!!extractingTargets.length" @click="doExtractAll"', ':disabled="scriptBusy || !!extractingTargets.length" @click="doExtractAll"'],
    ['class="btn btn-sm" :disabled="rn" @click="doBreakdown"', 'class="btn btn-sm" :disabled="scriptBusy" @click="doBreakdown"'],
    ['class="btn btn-primary" :disabled="rn" @click="doBreakdown"', 'class="btn btn-primary" :disabled="scriptBusy" @click="doBreakdown"'],
    ["watch(rawContent, v => { localRaw.value = v }, { immediate: true })\nwatch(scriptContent, v => { localScript.value = v }, { immediate: true })", 'let refreshSequence = 0'],
    ['async function refresh() {\n  try {\n    drama.value = await dramaAPI.get(dramaId)', `async function refresh() {
  const sequence = ++refreshSequence
  const revision = scriptRevision()
  const saveInProgress = savingScript.value
  try {
    const data = await dramaAPI.get(dramaId)
    if (sequence !== refreshSequence) return
    drama.value = data`],
    ['      episode.value = ep', `      const initialEpisode = !episode.value
      if (!saveInProgress && revision === scriptRevision()) episode.value = ep`],
    ['      } else if (epHasScript || epHasContent) scriptStep.value = 1\n      else scriptStep.value = 0', '      } else if (initialEpisode && (epHasScript || epHasContent)) scriptStep.value = 1'],
    [/^function saveRaw\(\)[^\n]+\nfunction saveScr[\s\S]*?^function skipRewrite\(\) \{[\s\S]*?^}/m, `async function saveRaw(notify = false) {
  const saved = await saveScript({ content: localRaw.value })
  if (saved && notify) toast.success(t('episode.script.saved'))
  return saved
}

async function saveScr(notify = false) {
  const saved = await saveScript({ script_content: localScript.value })
  if (saved && notify) toast.success(t('episode.script.saved'))
  return saved
}

async function advanceScript() {
  if (scriptBusy.value || !localScript.value.trim()) return
  if (localScript.value === scriptContent.value || await saveScr()) goMainStage('assets')
}

async function withSavedScript(run) {
  if (scriptBusy.value || !epId.value) return
  if (!localScript.value.trim()) {
    toast.warning(t('episode.prod.scriptFirst'))
    return
  }
  scriptAction.value = true
  try {
    if (!chatModelOverride() || !chatConfigId()) throw new Error('AI_MODEL_MISSING') // Validate before invoking AI.
    if (localScript.value === scriptContent.value || await saveScr()) await run()
  } catch (error) { toastError(error) } finally { scriptAction.value = false }
}

async function doRewrite() {
  if (scriptBusy.value || !epId.value) return
  if (!localRaw.value.trim()) {
    toast.warning(t('episode.script.rawRequired'))
    return
  }
  scriptAction.value = true
  const before = scriptContent.value
  try {
    const model = chatModelOverride(), configId = chatConfigId()
    if (!model || !configId) throw new Error('AI_MODEL_MISSING')
    if (localRaw.value !== rawContent.value && !await saveRaw()) return
    await runAgent('script_rewriter', '请读取剧本并改写为格式化剧本，然后保存', dramaId, epId.value, async () => {
      await refresh()
      if (!scriptContent.value.trim()) throw new Error('AI chưa lưu kịch bản hoàn chỉnh. Nội dung cũ được giữ.')
      if (scriptContent.value !== before) localScript.value = scriptContent.value
    }, model, configId)
  } catch (error) { toastError(error) } finally { scriptAction.value = false }
}

async function skipRewrite() {
  if (scriptBusy.value || !epId.value) return
  const raw = localRaw.value.trim()
  if (!raw) {
    toast.warning(t('episode.script.rawRequired'))
    return
  }
  if (!await saveScript({ content: localRaw.value, script_content: raw })) return
  localScript.value = raw
  toast.success(t('episode.script.skipDone'))
  panel.value = 'production'
  prodTab.value = 'assets'
}`],
    [/^function doExtract\(target\) \{[\s\S]*?^function doExtractAll\(\)[^\n]+/m, `function doExtract(target) { return extractFromScript([target]) }
function doExtractAll() { return extractFromScript(EXTRACT_TARGETS.value.map(item => item.key)) }

function extractFromScript(targets) {
  const available = targets.filter(target => !isExtracting(target))
  if (!available.length) return
  return withSavedScript(async () => {
    extractingTargets.value.push(...available)
    await Promise.all(available.map(async target => {
      try {
        await episodeAPI.extract(epId.value, target, chatModelOverride(), chatConfigId())
        pollExtractStatus(target)
      } catch (error) {
        extractingTargets.value = extractingTargets.value.filter(item => item !== target)
        toastError(error)
      }
    }))
  })
}`],
    ['function doBreakdown() {', 'function doBreakdown() { return withSavedScript(splitStoryboard) }\n\nfunction splitStoryboard() {'],
    ["  runAgent('storyboard_breaker'", "  return runAgent('storyboard_breaker'"],
  ])

  await apply('frontend/app/components/episode/StageScriptPanel.vue', [
    ['  running: boolean\n', '  running: boolean\n  scriptBusy: boolean\n'],
    [':disabled="!localRaw.trim()" @click="$emit(\'saveRaw\')"', ':disabled="scriptBusy || !localRaw.trim()" @click="$emit(\'saveRaw\')"'],
    [':value="localRaw"', ':value="localRaw" :readonly="scriptBusy"'],
    [':value="localScript"', ':value="localScript" :readonly="scriptBusy"'],
    [':disabled="!localRaw.trim() || running"', ':disabled="!localRaw.trim() || scriptBusy"'],
    ['              @blur="$emit(\'saveScript\')"', '              :aria-busy="scriptBusy"'],
    [':disabled="!localScript.trim()"', ':disabled="scriptBusy || !localScript.trim()"'],
    ['@click="$emit(\'saveScript\')"', ':disabled="scriptBusy" @click="$emit(\'saveScript\')"'],
  ])
}
