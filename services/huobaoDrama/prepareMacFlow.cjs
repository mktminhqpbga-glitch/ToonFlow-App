const { copyFileSync, readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const root = process.argv[2]
if (!root) throw new Error('Usage: node prepareMacFlow.cjs <Huobao source directory>')

function replace(path, rules) {
  const file = join(root, path)
  let source = readFileSync(file, 'utf8')
  for (const [before, after] of rules) {
    if (source.includes(after)) continue
    if (!(before instanceof RegExp ? before.test(source) : source.includes(before))) throw new Error(`Huobao integration changed in ${path}: ${before}`)
    source = source.replace(before, after)
  }
  writeFileSync(file, source)
}

for (const file of ['macFlowModels.vue', 'macFlowImagePicker.vue']) {
  copyFileSync(join(__dirname, file), join(root, 'frontend/app/components', file))
}
copyFileSync(join(__dirname, 'macFlowRoutes.ts'), join(root, 'backend/src/routes/macFlow.ts'))
copyFileSync(join(__dirname, 'useEpisodeScript.ts'), join(root, 'frontend/app/composables/useEpisodeScript.ts'))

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
replace('frontend/app/views/drama/episode.vue', [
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
    if (localScript.value === scriptContent.value || await saveScr()) await run()
  } finally { scriptAction.value = false }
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
    if (localRaw.value !== rawContent.value && !await saveRaw()) return
    await runAgent('script_rewriter', '请读取剧本并改写为格式化剧本，然后保存', dramaId, epId.value, async () => {
      await refresh()
      if (scriptContent.value !== before) localScript.value = scriptContent.value
    }, chatModelOverride(), chatConfigId())
  } finally { scriptAction.value = false }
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
