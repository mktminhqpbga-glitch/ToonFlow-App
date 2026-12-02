const { copyFileSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const root = process.argv[2]
if (!root) throw new Error('Usage: node prepareMacFlow.cjs <Huobao source directory>')

function replace(path, rules) {
  const file = join(root, path)
  let source = readFileSync(file, 'utf8')
  for (const [before, after] of rules) {
    const matches = before instanceof RegExp ? before.test(source) : source.includes(before)
    if (after ? source.includes(after) : !matches) continue
    if (!matches) throw new Error(`Huobao integration changed in ${path}: ${before}`)
    source = source.replace(before, after)
  }
  writeFileSync(file, source)
}

for (const file of ['macFlowModels.vue', 'macFlowImagePicker.vue', 'macFlowUpdates.vue']) {
  copyFileSync(join(__dirname, file), join(root, 'frontend/app/components', file))
}
copyFileSync(join(__dirname, 'macFlowUpdate.client.ts'), join(root, 'frontend/app/plugins/macFlowUpdate.client.ts'))
copyFileSync(join(__dirname, 'updateLifecycle.ts'), join(root, 'backend/src/utils/updateLifecycle.ts'))
copyFileSync(join(__dirname, 'macFlowRoutes.ts'), join(root, 'backend/src/routes/macFlow.ts'))
copyFileSync(join(__dirname, 'useEpisodeScript.ts'), join(root, 'frontend/app/composables/useEpisodeScript.ts'))
copyFileSync(join(__dirname, 'agentDiagnostics.ts'), join(root, 'backend/src/utils/agentDiagnostics.ts'))

replace('frontend/app/composables/useApi.ts', [
  ['async function req<T = any>(method: string, path: string, body?: any): Promise<T>', 'async function req<T = any>(method: string, path: string, body?: any, signal?: AbortSignal): Promise<T>'],
  ["const opts: RequestInit = { method, headers: { 'Content-Type': 'application/json' } }", "const opts: RequestInit = { method, signal, headers: { 'Content-Type': 'application/json' } }"],
  ["  put: <T = any>(p: string, b?: any) => req<T>('PUT', p, b),", "  put: <T = any>(p: string, b?: any, signal?: AbortSignal) => req<T>('PUT', p, b, signal),"],
  ['  update: (id: number, data: any) => api.put(`/episodes/${id}`, data),', '  update: (id: number, data: any, signal?: AbortSignal) => api.put(`/episodes/${id}`, data, signal),'],
])
replace('frontend/app/composables/useAgent.ts', [
  ['onDone?: () => void,', 'onDone?: () => void | Promise<void>,'],
  ["      toast.success(i18n.global.t('composables.agent.done'))\n      onDone?.()",
    "      await onDone?.()\n      toast.success(i18n.global.t('composables.agent.done'))"],
])
replace('backend/src/routes/episodes.ts', [
  ['  await db.update(schema.episodes).set(drizzleUpdates).where(eq(schema.episodes.id, id))\n  return success(c)', `  const [updated] = await db.update(schema.episodes).set(drizzleUpdates)
    .where(and(eq(schema.episodes.id, id), isNull(schema.episodes.deletedAt))).returning({ id: schema.episodes.id })
  if (!updated) return notFound(c, '剧集不存在')
  return success(c)`],
])

replace('frontend/nuxt.config.ts', [
  ["  app: {\n    head:", "  app: {\n    baseURL: '/huobao/',\n    head:"],
])
replace('frontend/app/composables/useApi.ts', [
  ["const BASE = '/api/v1'", "const BASE = '/huobao/api/v1'"],
])
replace('frontend/app/composables/useTour.ts', [
  [/fetch\('\/api\/v1\//g, "fetch('/huobao/api/v1/"],
])
replace('backend/src/index.ts', [
  ["serve({ fetch: app.fetch, port })", "serve({ fetch: app.fetch, port, hostname: process.env.HUOBAO_HOST || '127.0.0.1' })"],
])

replace('backend/src/agents/tools/storyboard-tools.ts', [
  ["the first batch must set replace_existing: true (clears all old storyboards for the episode, then writes), every following batch omits replace_existing (appends).", "the first batch must set replace_existing: true to stage a replacement without touching saved storyboards. Subsequent batches append to this draft; the FINAL batch must set final_batch: true to save the entire replacement."],
  ["    replace_existing: z.boolean().optional(),\n    storyboards: z.array(storyboardFields),", "    replace_existing: z.boolean().optional(),\n    final_batch: z.boolean().optional(),\n    storyboards: z.array(storyboardFields),"],
  ["execute: async ({ storyboards, replace_existing }, context) => {", "execute: async ({ storyboards: batch, replace_existing, final_batch }, context) => {"],
  ["    const ts = now()\n    logTaskProgress('StoryboardTool', 'save-begin',", `    const requestContext = context?.requestContext
    if (replace_existing === true && !requestContext) throw new Error('Không nhận được phiên tạo phân cảnh.')
    if (replace_existing === true) requestContext!.set('macFlowStoryboardDraft' as never, new Map<number, z.infer<typeof storyboardFields>>() as never)
    const staged = requestContext?.get('macFlowStoryboardDraft' as never) as Map<number, z.infer<typeof storyboardFields>> | undefined
    if (staged) {
      for (const item of batch) staged.set(item.shot_number, item)
      if (!final_batch) return { message: 'Đã chuẩn bị phân cảnh. Tiếp tục cho đến nhóm cuối.', count: batch.length }
      if (!staged.size) throw new Error('Chưa có phân cảnh hoàn chỉnh để lưu.')
      requestContext?.set('macFlowStoryboardDraft' as never, undefined as never)
    }
    const storyboards = staged ? [...staged.values()].sort((a, b) => a.shot_number - b.shot_number) : batch
    const ts = now()
    logTaskProgress('StoryboardTool', 'save-begin',`],
  ["    if (replace_existing === true) {\n      const existingStoryboardRows", "    if (replace_existing === true || staged) {\n      const existingStoryboardRows"],
  ["    // Check all voice references before replace_existing can remove the previous storyboards.\n    for (const sb of storyboards) {\n      await validateVideoPromptVoices(sb.video_prompt, dramaId, sb.character_ids)\n    }", "    // Verify every new storyboard before modifying any saved storyboards.\n    for (const sb of storyboards) {\n      await validateVideoPromptVoices(sb.video_prompt, dramaId, sb.character_ids)\n      await validateStoryboardBindings(episodeId, dramaId, sb.scene_id, sb.character_ids, sb.prop_ids)\n    }"],
  ["    for (const sb of storyboards) {\n      await validateStoryboardBindings(episodeId, dramaId, sb.scene_id, sb.character_ids, sb.prop_ids)\n      const existingId", "    for (const sb of storyboards) {\n      const existingId"],
])
replace('backend/src/services/ai.ts', [
  ["  model: string\n", "  model: string\n  models?: string[]\n  serviceType?: ServiceType\n"],
  ["    id: active.id,\n    provider: active.provider", "    id: active.id,\n    models,\n    serviceType,\n    provider: active.provider"],
  ["    id: row.id,\n    provider: row.provider", "    id: row.id,\n    models,\n    serviceType: row.serviceType as ServiceType,\n    provider: row.provider"],
])
replace('backend/src/agents/tools/script-tools.ts', [
  ["    const checked = applyBannedWords(content)", "    if (!content.trim()) return { error: 'Kịch bản không được để trống.' }\n    const checked = applyBannedWords(content)"],
  ["    await db.update(schema.episodes)\n      .set({ scriptContent: checked.text, updatedAt: now() })\n      .where(eq(schema.episodes.id, episodeId))", `    if (!checked.text.trim()) return { error: 'Kịch bản không được để trống.' }
    const [saved] = await db.update(schema.episodes)
      .set({ scriptContent: checked.text, updatedAt: now() })
      .where(eq(schema.episodes.id, episodeId)).returning({ id: schema.episodes.id })
    if (!saved) return { error: 'Không tìm thấy tập phim.' }
    context?.requestContext?.set('macFlowScriptSaved' as never, true as never)`],
])
replace('backend/src/routes/agent.ts', [
  ["    logTaskSuccess('Agent', agentType, { elapsedSeconds: elapsed })", `    if (agentType === 'script_rewriter' && requestContext.get('macFlowScriptSaved' as never) !== true) {
      return c.json({ code: 422, message: 'AI_SCRIPT_NOT_SAVED' }, 422)
    }
    logTaskSuccess('Agent', agentType, { elapsedSeconds: elapsed })`],
  ["import { success, badRequest } from '../utils/response.js'", "import { success, badRequest } from '../utils/response.js'\nimport { classifyAgentError } from '../utils/agentDiagnostics.js'"],
  ["    logTaskError('Agent', agentType, { elapsedSeconds: elapsed, error: err.message })\n    console.error(err.stack || err)\n    return badRequest(c, err.message || 'Agent 执行失败')", `    const issue = classifyAgentError(err)
    logTaskError('Agent', agentType, { elapsedSeconds: elapsed, status: issue.status, code: issue.code })
    return c.json({ code: issue.status, message: issue.code }, issue.status)`],
])
replace('backend/src/agents/index.ts', [
  ["import { getTextConfig, getTextProviderBaseUrl, getConfigById } from '../services/ai.js'", "import { getTextConfig, getTextProviderBaseUrl, getConfigById } from '../services/ai.js'\nimport { AgentSelectionError } from '../utils/agentDiagnostics.js'"],
  ["  const textConfig = (textConfigId ? await getConfigById(textConfigId) : null) || await getTextConfig()\n  const modelName = modelOverride || fileModel || textConfig.model", `  const textConfig = textConfigId !== undefined ? await getConfigById(textConfigId) : await getTextConfig().catch(() => { throw new AgentSelectionError('AI_CONFIG_MISSING') })
  if (!textConfig || (textConfig.serviceType && textConfig.serviceType !== 'text')) throw new AgentSelectionError('AI_CONFIG_MISSING')
  const modelName = modelOverride || fileModel || textConfig.model
  if (!modelName || (textConfig.models && !textConfig.models.includes(modelName))) throw new AgentSelectionError('AI_MODEL_MISSING')`],
  ["      model: buildModel(type),", "      model: buildModel(type),\n      maxRetries: 0,"],
  ["第一批调用必须带 replace_existing: true（先清空该集旧分镜再写入，保证整集重新生成时不留旧镜头），后续每批省略 replace_existing（追加保存）。", "第一批调用带 replace_existing: true 只在当前会话缓存新分镜，不删除旧分镜；中间批次省略 replace_existing，最后一批必须带 final_batch: true 才一次保存整集。若中途停止则旧分镜不受影响。"],
])

replace('backend/src/index.ts', [
  ["import serverUpdate from './routes/serverUpdate.js'", "import serverUpdate from './routes/serverUpdate.js'\nimport macFlow from './routes/macFlow.js'"],
  ["api.route('/server-update', serverUpdate)", "api.route('/server-update', serverUpdate)\napi.route('/macFlow', macFlow)"],
])
replace('backend/src/routes/aiConfigs.ts', [
  ['function withParsedFields(r: any) {\n  return {', `function withParsedFields(r: any) {
  const macFlowManaged = typeof r.baseUrl === 'string' && r.baseUrl.endsWith('/api/huobao/bridge')
  return {`],
  ['    ...toSnakeCase(r),', "    ...toSnakeCase(r),\n    ...(macFlowManaged ? { api_key: '' } : {}),"],
])
replace('frontend/app/pages/settings.vue', [
  ["import BaseSelect from '~/components/BaseSelect.vue'", "import BaseSelect from '~/components/BaseSelect.vue'\nimport macFlowModels from '~/components/macFlowModels.vue'"],
  ['          <section class="card quick-card">', '          <macFlowModels @saved="loadCfgs" />\n          <details class="serviceOptions">\n            <summary>Dịch vụ AI khác</summary>\n          <section class="card quick-card">'],
  ['          </div>\n        </div>\n\n        <!-- ===== 风格预设 ===== -->', '          </div>\n          </details>\n        </div>\n\n        <!-- ===== 风格预设 ===== -->'],
  ['function byType(t) { return cfgs.value.filter(c => c.service_type === t) }', "function byType(t) { return cfgs.value.filter(c => c.service_type === t && !c.base_url?.endsWith('/api/huobao/bridge')) }"],
  ['<style scoped>\n', '<style scoped>\n.serviceOptions > summary { padding: 10px 0; cursor: pointer; }\n'],
])
replace('frontend/app/layouts/default.vue', [
  ['      <div class="header-left">', '      <div class="header-left">\n        <a v-if="macFlowHome" :href="macFlowHome" class="nav-link">← MacFlow</a>'],
  ["import { aiConfigAPI } from '~/composables/useApi'", "import { api, aiConfigAPI } from '~/composables/useApi'"],
  ['const showBrandImage = ref(true)', 'const showBrandImage = ref(true)\nconst macFlowHome = ref(\'\')\nonMounted(async () => {\n  try { macFlowHome.value = new URL(\'/#/home\', (await api.get(\'/macFlow/info\')).macFlowUrl).href } catch { /* Huobao can open independently. */ }\n})'],
])
replace('frontend/app/utils/text-model-selection.ts', [
  ["  const selected = options.find(option => option.key === selectedKey)\n    ?? options.find(option => option.model === selectedKey) // 兼容旧版存储的裸模型名\n    ?? options[0]", `  const legacy = options.filter(option => option.model === selectedKey)
  const selected = selectedKey ? options.find(option => option.key === selectedKey) ?? (legacy.length === 1 ? legacy[0] : undefined) : options[0]
  if (!selected && selectedKey) throw new Error('AI_MODEL_MISSING')`],
])
replace('frontend/app/components/ModelSelect.vue', [
  ["const currentLabel = computed(() => currentOption.value ? modelLabel(currentOption.value.model) : effectiveDefaultLabel.value)", "const currentLabel = computed(() => currentOption.value ? modelLabel(currentOption.value.model) : (props.modelValue ? 'Mô hình đã lưu không còn khả dụng' : effectiveDefaultLabel.value))"],
])
replace('frontend/app/views/drama/episode.vue', [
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
  ['@click="saveRaw(); toast.success(t(\'episode.script.saved\'))"', '@click="saveRaw(true)" :disabled="scriptBusy"'],
  ['            v-model="localRaw"', '            v-model="localRaw"\n            :readonly="scriptBusy"'],
  ['              <button v-if="rawContent" class="btn btn-sm" @click="skipRewrite">', `              <button v-if="scriptContent || localScript" class="btn btn-sm" :disabled="scriptBusy" @click="saveScr(true)">
                {{ savingScript ? t('episode.script.saving') : t('common.save') }}
              </button>
              <button v-if="localRaw.trim()" class="btn btn-sm" :disabled="scriptBusy" @click="skipRewrite">`],
  ['v-model="localScript" :placeholder', 'v-model="localScript" :readonly="scriptBusy" :placeholder'],
  ['v-if="!scriptContent && !rn"', 'v-if="!scriptContent && !localScript && !rn"'],
  ['@click="doRewrite" :disabled="rn"', '@click="doRewrite" :disabled="scriptBusy"'],
  ['class="btn btn-primary" @click="doRewrite"', 'class="btn btn-primary" :disabled="scriptBusy" @click="doRewrite"'],
  ['class="btn" @click="skipRewrite"', 'class="btn" :disabled="scriptBusy" @click="skipRewrite"'],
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
  ["import LocaleSwitcher from '~/components/LocaleSwitcher.vue'", "import LocaleSwitcher from '~/components/LocaleSwitcher.vue'\nimport macFlowImagePicker from '~/components/macFlowImagePicker.vue'"],
  ['      <ConfirmDialog\n        :open="assetDelete.open"', `      <macFlowImagePicker v-if="assetImageTarget" :busy="isUploadingAsset(assetImageTarget.kind, assetImageTarget.id)"
        @close="assetImageTarget = null" @local="file => saveAssetImage(() => uploadAPI.image(file))"
        @use="assetPath => saveAssetImage(() => api.post('/macFlow/useImage', { assetPath }))" />
      <ConfirmDialog
        :open="assetDelete.open"`],
  [/^function pickFile\(accept, cb\) \{[\s\S]*?^}/m, 'const assetImageTarget = ref(null)'],
  [/^function uploadAssetImage\(kind, id\) \{[\s\S]*?^}/m, `function uploadAssetImage(kind, id) {
  if (!isUploadingAsset(kind, id)) assetImageTarget.value = { kind, id }
}

async function saveAssetImage(upload) {
  const target = assetImageTarget.value
  if (!target || isUploadingAsset(target.kind, target.id)) return
  const { kind, id } = target
  const key = kind + ':' + id
  uploadingAssetKeys.value.push(key)
  try {
    const res = await upload()
    const payload = { image_url: res.path, local_path: res.path }
    if (kind === 'character') await characterAPI.update(id, payload)
    else if (kind === 'scene') await sceneAPI.update(id, payload)
    else await propAPI.update(id, payload)
    assetImageTarget.value = null
    toast.success(t('episode.upload.assetDone', { type: assetUploadLabelMap.value[kind] || '' }))
    await refresh()
  } catch (error) {
    toastError(error)
  } finally {
    uploadingAssetKeys.value = uploadingAssetKeys.value.filter(k => k !== key)
  }
}`],
])

copyFileSync(join(__dirname, 'workflowContext.ts'), join(root, 'backend/src/services/workflowContext.ts'))
copyFileSync(join(__dirname, 'workflowSettings.vue'), join(root, 'frontend/app/components/workflowSettings.vue'))
replace('backend/src/index.ts', [
  ["import macFlow from './routes/macFlow.js'", "import macFlow from './routes/macFlow.js'\nimport workflowSettings from './services/workflowContext.js'"],
  ["api.route('/macFlow', macFlow)", "api.route('/macFlow', macFlow)\napi.route('/workflow-settings', workflowSettings)"],
])
replace('frontend/app/views/drama/episode.vue', [
  ['        <div class="studio-actions">\n          <LocaleSwitcher />',
    '        <div class="studio-actions">\n          <workflowSettings :dramaId="dramaId" />\n          <LocaleSwitcher />'],
  ["import { api, dramaAPI, episodeAPI,", "import workflowSettings from '~/components/workflowSettings.vue'\nimport { api, dramaAPI, episodeAPI,"],
  ["      drama_id: dramaId,\n      episode_id: epId.value,\n      model: chatModelOverride() || undefined,\n      config_id: chatConfigId() || undefined,",
    "      drama_id: dramaId,\n      episode_id: epId.value,\n      storyboard_id: sb.id,\n      model: chatModelOverride() || undefined,\n      config_id: chatConfigId() || undefined,"],
])
replace('frontend/app/composables/useApi.ts', [
  ["'color:#ccc', body || '')", "'color:#ccc', path.startsWith('/workflow-settings/') ? '' : body || '')"],
])
replace('backend/src/services/final-prompt.ts', [
  ["import { buildAgentRequestContext } from '../agents/context.js'", "import { buildAgentRequestContext } from '../agents/context.js'\nimport { composeWorkflowPrompt } from './workflowContext.js'"],
  ["dramaId: number, message: string, opts?: PromptAgentOptions", "dramaId: number, target: { characterId?: number, sceneId?: number, propId?: number, previous: string | null }, message: string, opts?: PromptAgentOptions"],
  ["  await agent.generate([{ role: 'user', content: message }], { maxSteps: 12, requestContext })", `  const { previous, ...asset } = target
  requestContext.set('macFlowAssetTarget' as never, asset as never)
  const original = previous ? message + '\\n\\nPrompt hiện có để soạn lại:\\n' + previous : message
  const content = await composeWorkflowPrompt('rewrite', { episodeId, dramaId, ...asset }, original)
  await agent.generate([{ role: 'user', content }], { maxSteps: 12, requestContext })
  if (requestContext.get('macFlowPromptSaved' as never) !== true) throw new Error('AI chưa lưu được prompt cho đúng tư liệu.')`],
  ["await runPromptAgent(episodeId, char.dramaId,", "await runPromptAgent(episodeId, char.dramaId, { characterId: char.id, previous: char.finalPrompt },"],
  ["await runPromptAgent(episodeId, scene.dramaId,", "await runPromptAgent(episodeId, scene.dramaId, { sceneId: scene.id, previous: scene.finalPrompt },"],
  ["await runPromptAgent(episodeId, prop.dramaId,", "await runPromptAgent(episodeId, prop.dramaId, { propId: prop.id, previous: prop.finalPrompt },"],
])
replace('backend/src/services/video-prompts.ts', [
  ["import { buildAgentRequestContext } from '../agents/context.js'", "import { buildAgentRequestContext } from '../agents/context.js'\nimport { composeWorkflowPrompt } from './workflowContext.js'"],
  ["        await agent.generate([{\n          role: 'user',\n          content:", "        const original ="],
  ["        }], { maxSteps: 8, requestContext })", `        requestContext.set('macFlowStoryboardTarget' as never, sb.id as never)
        requestContext.set('macFlowPromptSaved' as never, false as never)
        const content = await composeWorkflowPrompt('rewrite', { episodeId, dramaId, storyboardId: sb.id }, original)
        await agent.generate([{ role: 'user', content }], { maxSteps: 8, requestContext })
        if (requestContext.get('macFlowPromptSaved' as never) !== true) throw new Error('AI chưa lưu được prompt cho đúng cảnh.')`],
  ["只传 storyboard_id 和 video_prompt 两个键,不要回传该分镜的其他任何字段,不要重新拆分整集。`,", "只传 storyboard_id 和 video_prompt 两个键,不要回传该分镜的其他任何字段,不要重新拆分整集。`.trim()"],
])
replace('backend/src/routes/agent.ts', [
  ["import { classifyAgentError } from '../utils/agentDiagnostics.js'", "import { classifyAgentError } from '../utils/agentDiagnostics.js'\nimport { composeWorkflowPrompt } from '../services/workflowContext.js'"],
  ["    const result = await agent.generate(\n      [{ role: 'user', content: message }],", `    const target = agentType === 'prompt_generator' && body.storyboard_id !== undefined ? Number(body.storyboard_id) : undefined
    if (target !== undefined) requestContext.set('macFlowStoryboardTarget' as never, target as never)
    const content = agentType === 'prompt_generator' || agentType === 'storyboard_breaker'
      ? await composeWorkflowPrompt('rewrite', { dramaId: Number(drama_id), episodeId: Number(episode_id),
        storyboardId: target }, message)
      : message
    const result = await agent.generate(
      [{ role: 'user', content }],`],
  ["    const elapsed = ((performance.now() - startTime) / 1000).toFixed(1)", `    if (target !== undefined && requestContext.get('macFlowPromptSaved' as never) !== true) {
      return c.json({ code: 422, message: 'AI chưa lưu được prompt cho đúng cảnh.' }, 422)
    }
    const elapsed = ((performance.now() - startTime) / 1000).toFixed(1)`],
])
replace('backend/src/services/generation.ts', [
  ["import { getActiveConfig, getConfigById } from './ai.js'", "import { getActiveConfig, getConfigById } from './ai.js'\nimport { composeWorkflowPrompt } from './workflowContext.js'"],
  ["  const id = await createTask('image', config, {", "  const prompt = await composeWorkflowPrompt('image', params, params.prompt)\n  const id = await createTask('image', config, {"],
  ["    propId: params.propId,\n    prompt: params.prompt,",
    "    propId: params.propId,\n    prompt,"],
  ["    params.referenceAudioUrls = await prepareReferenceAudio", `    const prompt = await composeWorkflowPrompt('video', params, params.prompt || '', config.provider === 'aliyun' ? 20000 : 100000)
    params.referenceAudioUrls = await prepareReferenceAudio`],
  ["      dramaId: params.dramaId,\n      prompt: params.prompt,", "      dramaId: params.dramaId,\n      prompt,"],
])
replace('backend/src/routes/tasks.ts', [
  ["import { getDramaStylePrompt } from '../services/style-preset.js'\n", ""],
  [`    // 视频生成时把项目视觉风格词注入提示词最前方（与图片侧的自动注入保持一致口径）
    let videoPrompt = videoBody?.prompt
    if (type === 'video' && String(videoPrompt || '').trim()) {
      const dramaId = body.drama_id ?? storyboardDramaId ?? null
      const stylePrompt = await getDramaStylePrompt(dramaId)
      if (stylePrompt) videoPrompt = \`${'${stylePrompt}'}，\\n${'${videoPrompt}'}\`
    }

`, ""],
  ["        dramaId: body.drama_id,\n        prompt: videoPrompt,", "        dramaId: body.drama_id ?? storyboardDramaId,\n        prompt: videoBody!.prompt,"],
])

for (const { table, variable, parameter, targetId, label } of [
  { table: 'characters', variable: 'c', parameter: 'character_id', targetId: 'characterId', label: 'Character' },
  { table: 'scenes', variable: 's', parameter: 'scene_id', targetId: 'sceneId', label: 'Scene' },
  { table: 'props', variable: 'p', parameter: 'prop_id', targetId: 'propId', label: 'Prop' },
]) {
  const filter = `      .filter(${variable} => !${variable}.deletedAt)`
  replace('backend/src/agents/tools/image-prompt-tools.ts', [
    [filter, `      .filter(${variable} => !${variable}.deletedAt && (!context?.requestContext?.get('macFlowAssetTarget' as never) ||
        (context.requestContext.get('macFlowAssetTarget' as never) as { ${targetId}?: number }).${targetId} === ${variable}.id))`],
    [`    if (!${variable}) return { error: '${label} not found' }`, `    const target = context?.requestContext?.get('macFlowAssetTarget' as never) as { ${targetId}?: number } | undefined
    if (!${variable} || ${variable}.deletedAt || ${variable}.dramaId !== dramaId || (target && target.${targetId} !== ${parameter}) || !prompt.trim()) {
      return { error: 'Dữ kiện hoặc prompt không khớp tư liệu đang xử lý.' }
    }`],
    [`      .where(eq(schema.${table}.id, ${parameter}))\n\n    return {`,
      `      .where(eq(schema.${table}.id, ${parameter}))
    context?.requestContext?.set('macFlowPromptSaved' as never, true as never)

    return {`],
  ])
}
replace('backend/src/agents/tools/storyboard-tools.ts', [
  ["  execute: async ({ storyboard_id, ...fields }, context) => {", `  execute: async ({ storyboard_id, ...fields }, context) => {
    const target = context?.requestContext?.get('macFlowStoryboardTarget' as never)
    if (target !== undefined && (target !== storyboard_id || !fields.video_prompt?.trim() || Object.keys(fields).length !== 1)) {
      return { error: 'Chỉ lưu video_prompt của đúng cảnh đang soạn.' }
    }`],
  ["    return { message: `Storyboard ${storyboard_id} updated` }", `    if (target !== undefined) context?.requestContext?.set('macFlowPromptSaved' as never, true as never)
    return { message: \`Storyboard ${'${storyboard_id}'} updated\` }`],
])
replace('backend/src/agents/tools/storyboard-tools.ts', [
  [`    if (!ep) return { error: 'Episode not found' }
    const script = ep.scriptContent || ep.content
    if (!script) return { error: 'Episode has no script' }

    const charLinks = await db.select().from(schema.episodeCharacters)
      .where(eq(schema.episodeCharacters.episodeId, episodeId))
    const sceneLinks = await db.select().from(schema.episodeScenes)
      .where(eq(schema.episodeScenes.episodeId, episodeId))
    const propLinks = await db.select().from(schema.episodeProps)
      .where(eq(schema.episodeProps.episodeId, episodeId))`, `    if (!ep || ep.dramaId !== dramaId || ep.deletedAt) return { error: 'Episode not found' }
    const target = context?.requestContext?.get('macFlowStoryboardTarget' as never) as number | undefined
    const shot = target === undefined ? undefined : await db.select().from(schema.storyboards)
      .where(eq(schema.storyboards.id, target)).get()
    if (target !== undefined && (!shot || shot.episodeId !== episodeId || shot.deletedAt)) return { error: 'Không tìm thấy cảnh.' }
    const script = shot ? shot.description || '' : ep.scriptContent || ep.content || ''
    if (!script && !shot) return { error: 'Episode has no script' }

    const charLinks = shot ? await db.select().from(schema.storyboardCharacters)
      .where(eq(schema.storyboardCharacters.storyboardId, shot.id)) : await db.select().from(schema.episodeCharacters)
      .where(eq(schema.episodeCharacters.episodeId, episodeId))
    const sceneLinks = shot ? [{ sceneId: shot.sceneId }] : await db.select().from(schema.episodeScenes)
      .where(eq(schema.episodeScenes.episodeId, episodeId))
    const propLinks = shot ? await db.select().from(schema.storyboardProps)
      .where(eq(schema.storyboardProps.storyboardId, shot.id)) : await db.select().from(schema.episodeProps)
      .where(eq(schema.episodeProps.episodeId, episodeId))`],
  ['.filter(c => !linkedCharacterIds.size || linkedCharacterIds.has(c.id))',
    '.filter(c => (!shot && !linkedCharacterIds.size) || linkedCharacterIds.has(c.id))'],
  ['.filter(s => !linkedSceneIds.size || linkedSceneIds.has(s.id))',
    '.filter(s => (!shot && !linkedSceneIds.size) || linkedSceneIds.has(s.id))'],
  ['.filter(p => !linkedPropIds.size || linkedPropIds.has(p.id))',
    '.filter(p => (!shot && !linkedPropIds.size) || linkedPropIds.has(p.id))'],
  ['      .filter(sb => !sb.deletedAt)\n      .map(async (sb) => {',
    '      .filter(sb => !sb.deletedAt && (!shot || shot.id === sb.id))\n      .map(async (sb) => {'],
])

for (const [file, name] of [['extraction', 'hasPendingExtraction'], ['video-prompts', 'hasPendingVideoPrompts']]) {
  const path = join(root, `backend/src/services/${file}.ts`)
  const source = readFileSync(path, 'utf8')
  if (!source.includes(`export function ${name}()`)) writeFileSync(path, source + `\nexport function ${name}() { return [...tasks.values()].some(task => task.status === 'running') }\n`)
}
replace('backend/src/index.ts', [
  ["import serverUpdate from './routes/serverUpdate.js'", "import updateLifecycle from './utils/updateLifecycle.js'\nimport serverUpdate from './routes/serverUpdate.js'"],
  ["const app = new Hono()", "const app = new Hono()\napp.route('/', updateLifecycle)"],
])

replace('frontend/app/pages/settings.vue', [
  ["import macFlowModels from '~/components/macFlowModels.vue'", "import macFlowModels from '~/components/macFlowModels.vue'\nimport macFlowUpdates from '~/components/macFlowUpdates.vue'"],
  ['          <macFlowModels @saved="loadCfgs" />', '          <macFlowUpdates />\n          <macFlowModels @saved="loadCfgs" />'],
])
