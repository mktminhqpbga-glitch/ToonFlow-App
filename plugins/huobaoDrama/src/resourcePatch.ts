import { readFile, writeAtomic, readdir, mkdir } from "@toonflow/file";
import { transformSource } from "@toonflow/i18n/transform";
import { resolve } from "node:path";
import vietnamese from "../resources/vietnamese.json";
import bridgeSource from "../resources/bridge.ts" with { type: "text" };
import errorSource from "../resources/vietnameseErrors.ts" with { type: "text" };
import agentDiagnostics from "../resources/agentDiagnostics.ts" with { type: "text" };
import episodeScript from "../resources/useEpisodeScript.ts" with { type: "text" };
import pickerSource from "../resources/toonflowAssetPicker.vue" with { type: "text" };
import pickerState from "../resources/useToonflowAssetPicker.ts" with { type: "text" };
import urlHelper from "../resources/toonflowUrls.ts" with { type: "text" };
import inlineMessages from "../resources/inlineVietnamese.json";
import inlineHelper from "../resources/inlineVietnamese.ts" with { type: "text" };
import vietnameseFonts from "@toonflow/assets/fonts/vietnameseFonts.json";
import vietnameseCss from "@toonflow/assets/fonts/vietnamese.css" with { type: "text" };
import fontLicense from "@toonflow/assets/fonts/license.txt" with { type: "text" };
import { patchEpisodeEditing } from "./episodeEditing";

export async function patchResource(root: string) {
  let fontCss = vietnameseCss;
  await mkdir(resolve(root, "frontend/public/fonts"), { recursive: true });
  await writeAtomic(resolve(root, "frontend/public/fonts/license.txt"), fontLicense);
  for (const [name, content] of Object.entries(vietnameseFonts)) fontCss = fontCss.replaceAll(`./${name}`, `data:font/woff2;base64,${content}`);
  async function replace(path: string, before: string | RegExp, after: string) {
    const target = resolve(root, path);
    const text = await readFile(target, "utf8");
    if (!(typeof before === "string" ? text.includes(before) : before.test(text))) throw new Error(`Huobao không còn tương thích với phần tích hợp: ${path} · ${before}`);
    await writeAtomic(target, typeof before === "string" ? text.replaceAll(before, after) : text.replace(before, after));
  }
  const messages: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(vietnamese)) {
    const parts = key.split(".");
    const field = parts.pop()!;
    let target = messages;
    for (const part of parts) target = (target[part] ??= {}) as Record<string, unknown>;
    target[field] = value;
  }
  await writeAtomic(resolve(root, "frontend/app/locales/vi.json"), JSON.stringify(messages, null, 2));
  const studioCss = resolve(root, "frontend/app/assets/studio.css");
  await writeAtomic(studioCss, `${await readFile(studioCss, "utf8")}\n${fontCss}\n:root{--font-body:var(--toonflow-font-family)}\n`);
  await writeAtomic(resolve(root, "frontend/app/composables/vietnameseErrors.ts"), errorSource);
  await writeAtomic(resolve(root, "frontend/app/composables/useEpisodeScript.ts"), episodeScript);
  await writeAtomic(resolve(root, "backend/src/utils/agentDiagnostics.ts"), agentDiagnostics);
  await patchEpisodeEditing(replace);
  const inlineDictionary: Record<string, string> = {};
  for (const language of ["zh", "en"]) {
    const catalog = JSON.parse(await readFile(resolve(root, `frontend/app/locales/${language}.json`), "utf8"));
    function flatten(value: Record<string, unknown>, prefix = "") {
      for (const [key, item] of Object.entries(value)) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (item && typeof item === "object") flatten(item as Record<string, unknown>, path);
        else if (path in vietnamese) inlineDictionary[String(item)] = (vietnamese as Record<string, string>)[path]!;
      }
    }
    flatten(catalog);
  }
  for (const [sources, text] of inlineMessages as [string[], string][]) for (const source of sources) inlineDictionary[source] = text;
  await writeAtomic(resolve(root, "frontend/app/composables/useToonflowAssetPicker.ts"), pickerState);
  await writeAtomic(resolve(root, "frontend/app/composables/toonflowUrls.ts"), urlHelper);
  await writeAtomic(resolve(root, "frontend/app/components/toonflowAssetPicker.vue"), pickerSource);
  await replace("frontend/app/app.vue", "  <MigrateOverlay />", "  <MigrateOverlay />\n  <toonflowAssetPicker />");
  await replace("frontend/app/app.vue", "import { onMounted } from 'vue'", "import { onMounted } from 'vue'\nimport toonflowAssetPicker from '~/components/toonflowAssetPicker.vue'");
  const episodePath = resolve(root, "frontend/app/views/drama/episode.vue");
  let episode = await readFile(episodePath, "utf8");
  episode = episode.replace(/function pickFile\(accept, cb\) \{[\s\S]*?^\}/m, "function pickFile(accept, cb) {\n  void chooseToonflowFile(accept).then(file => file && cb(file)).catch(toastError)\n}");
  episode = episode.replace(/<script setup(?: lang="ts")?>/, tag => `${tag}\nimport { chooseToonflowFile } from '~/composables/useToonflowAssetPicker'`);
  await writeAtomic(episodePath, episode);
  const detailPath = resolve(root, "frontend/app/views/drama/detail.vue");
  let detail = await readFile(detailPath, "utf8");
  detail = detail.replace(/function uploadMaterial\(m\) \{[\s\S]*?^\}/m, block => block.replace("function uploadMaterial(m)", "async function uploadMaterial(m)")
    .replace("  const input = document.createElement('input')\n  input.type = 'file'\n  input.accept = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp'\n  input.onchange = async () => {\n    const file = input.files?.[0]", "  const file = await chooseToonflowFile('image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp')")
    .replace("  }\n  input.click()\n}", "}"));
  detail = detail.replace(/<script setup(?: lang="ts")?>/, tag => `${tag}\nimport { chooseToonflowFile } from '~/composables/useToonflowAssetPicker'`);
  await writeAtomic(detailPath, detail);
  await replace("frontend/app/composables/useApi.ts", "const BASE = '/api/v1'", "import { vietnameseError } from './vietnameseErrors'\nimport { toonflowBase } from './toonflowUrls'\nconst BASE = `${toonflowBase()}api/v1`");
  await replace("frontend/app/composables/useAgent.ts", "fetch(`/api/v1/agent/", "fetch(`${toonflowBase()}api/v1/agent/");
  await replace("frontend/app/composables/useTour.ts", "fetch('/api/v1/settings/tours-seen'", "fetch(`${toonflowBase()}api/v1/settings/tours-seen`");
  for (const file of ["useAgent.ts", "useTour.ts"]) {
    const path = resolve(root, "frontend/app/composables", file);
    await writeAtomic(path, `import { toonflowBase } from './toonflowUrls'\n${await readFile(path, "utf8")}`);
  }
  await replace("frontend/app/composables/useMedia.ts", "  el.src = orig", "  el.src = toonflowUrl(orig)");
  const mediaPath = resolve(root, "frontend/app/composables/useMedia.ts");
  await writeAtomic(mediaPath, `import { toonflowUrl } from './toonflowUrls'\n${await readFile(mediaPath, "utf8")}`);
  await replace("frontend/app/composables/useApi.ts", "json.message || `${resp.status}`", "vietnameseError(json.message || '') || json.message || `Lỗi HTTP ${resp.status}`");
  await replace("frontend/app/composables/useToast.ts", "export function parseErrorDetail(", "function parseOriginalErrorDetail(");
  const toastPath = resolve(root, "frontend/app/composables/useToast.ts");
  await writeAtomic(toastPath, `import { translate as translateInline } from './inlineVietnamese'\nimport { vietnameseError } from './vietnameseErrors'\n${await readFile(toastPath, "utf8")}\nexport function parseErrorDetail(err: unknown, opts?: { fallback?: string }): ParsedErrorInfo {\n  const result = parseOriginalErrorDetail(err, opts)\n  const raw = redactErrorText(messageOf(err))\n  const known = vietnameseError(raw)\n  if (known || /[ăâđêôơưĂÂĐÊÔƠƯ]/u.test(raw) && !TECHY_RE.test(raw)) return { ...result, summary: known || raw, detail: known ? raw : result.detail }\n  return { ...result, summary: translateInline(result.summary), hint: translateInline(result.hint) }\n}\n`);
  await replace("frontend/app/composables/i18n.ts", "import ko from '../locales/ko.json'", "import ko from '../locales/ko.json'\nimport vi from '../locales/vi.json'");
  await replace("frontend/app/composables/i18n.ts", "'zh' | 'en' | 'ja' | 'ko'", "'zh' | 'en' | 'ja' | 'ko' | 'vi'");
  await replace("frontend/app/composables/i18n.ts", "  { value: 'zh', label: '中文' },\n  { value: 'en', label: 'English' },\n  { value: 'ja', label: '日本語' },\n  { value: 'ko', label: '한국어' },", "  { value: 'vi', label: 'Tiếng Việt' },");
  await replace("frontend/app/composables/i18n.ts", "  return 'zh'", "  return 'vi'");
  await replace("frontend/app/composables/i18n.ts", "fallbackLocale: 'zh'", "fallbackLocale: 'vi'");
  await replace("frontend/app/composables/i18n.ts", "messages: { zh, en, ja, ko }", "messages: { zh, en, ja, ko, vi }");
  await replace("frontend/app/composables/i18n.ts", "i18n.global.locale.value = locale", "i18n.global.locale.value = 'vi'");
  const settingsPath = resolve(root, "frontend/app/pages/settings.vue");
  let settings = await readFile(settingsPath, "utf8");
  settings = settings.replace(/const contentLangOptions = \[[\s\S]*?\]/, "const contentLangOptions = [{ value: 'vi', label: 'Tiếng Việt', shortLabel: 'Tiếng Việt' }]").replace("const contentLanguage = ref('zh')", "const contentLanguage = ref('vi')");
  const aiPanel = /        <!-- ===== AI 服务配置 ===== -->[\s\S]*?(?=        <!-- ===== 风格预设 ===== -->)/;
  if (!aiPanel.test(settings)) throw new Error("Không xác định được phần cấu hình AI Huobao để tích hợp MacFlow.");
  settings = settings.replace(aiPanel, `        <div v-if="tab === 'ai'" class="settings-scroll">
          <div class="settings-head"><h2 class="settings-title">AI dùng chung với MacFlow</h2><p class="settings-desc">Mô hình và khóa API được quản lý trong MacFlow. Chọn mô hình sử dụng ở bảng cài đặt kết nối phía trên Huobao rồi lưu và đồng bộ.</p></div>
          <section class="card svc-group" style="padding:20px;display:flex;gap:12px;flex-wrap:wrap">
            <button class="btn btn-primary" @click="openMacflowSettings('languageModel')">Mô hình văn bản</button>
            <button class="btn btn-primary" @click="openMacflowSettings('mediaModel')">Mô hình ảnh và video</button>
          </section>
        </div>

`);
  settings = settings.replace(/<script setup(?: lang="ts")?>/, tag => `${tag}\nfunction openMacflowSettings(panel) { if (window.parent !== window) window.parent.postMessage({ type: 'toonflow:open-settings', panel }, window.location.origin) }`);
  await writeAtomic(settingsPath, settings);
  await replace("frontend/nuxt.config.ts", "title: '火宝短剧'", "title: 'Huobao Drama'");
  for (const path of ["backend/src/services/app-settings.ts", "backend/src/routes/skills.ts", "backend/src/routes/prompts.ts"]) await replace(path, "['zh', 'en', 'ja', 'ko']", "['zh', 'en', 'ja', 'ko', 'vi']");
  await replace("backend/src/services/app-settings.ts", "return isContentLanguage(row?.value) ? row.value : 'zh'", "return 'vi'");
  await writeAtomic(resolve(root, "backend/src/services/toonflowBridge.ts"), bridgeSource);
  await replace("backend/src/index.ts", "await resumeInterruptedTasks()", "await seedToonflowModels()\nawait resumeInterruptedTasks()");
  await replace("backend/src/index.ts", "import 'dotenv/config'", "import 'dotenv/config'\nimport { seedToonflowModels, seedToonflowStyles } from './services/toonflowBridge.js'");
  await replace("backend/src/index.ts", "api.route('/style-presets', stylePresets)", "api.post('/toonflow/styles/sync', async c => { await seedToonflowStyles(); return c.json({ code: 200, data: null }) })\napi.route('/style-presets', stylePresets)");
  await replace("backend/src/index.ts", "await seedToonflowModels()", "await seedToonflowModels()\nawait seedToonflowStyles()");
  await replace("backend/src/index.ts", "serve({ fetch: app.fetch, port })", "serve({ fetch: app.fetch, port, hostname: '127.0.0.1' })");
  await replace("backend/src/services/ai.ts", "image: ['openai', 'gemini', 'volcengine']", "image: ['toonflow', 'openai', 'gemini', 'volcengine']");
  await replace("backend/src/services/ai.ts", "video: ['volcengine', 'minimax', 'aliyun']", "video: ['toonflow', 'volcengine', 'minimax', 'aliyun']");
  // Retain independent Huobao configs in SQLite, but route this integration only
  // through currently available MacFlow models (including explicit config IDs).
  await replace("backend/src/services/ai.ts", "r.isActive && isOfficialProvider(serviceType, r.provider)", "r.isActive && r.name.startsWith('[Toonflow] ') && r.baseUrl === process.env.TOONFLOW_BRIDGE_ORIGIN && isOfficialProvider(serviceType, r.provider)");
  await replace("backend/src/services/ai.ts", "if (!row || !row.isActive)", "if (!row || !row.isActive || !row.name.startsWith('[Toonflow] ') || row.baseUrl !== process.env.TOONFLOW_BRIDGE_ORIGIN)");
  await replace("backend/src/routes/aiConfigs.ts", "if (serviceType) rows = rows.filter(r => r.serviceType === serviceType)", "rows = rows.filter(r => r.isActive && r.name.startsWith('[Toonflow] ') && r.baseUrl === process.env.TOONFLOW_BRIDGE_ORIGIN)\n  if (serviceType) rows = rows.filter(r => r.serviceType === serviceType)");
  await replace("backend/src/index.ts", "api.route('/ai-configs', aiConfigs)", "api.use('/ai-configs/*', async (c, next) => c.req.method === 'GET' ? next() : c.json({ code: 409, message: 'Hãy cấu hình mô hình trong MacFlow rồi lưu và đồng bộ kết nối Huobao.' }, 409))\napi.route('/ai-configs', aiConfigs)");
  await replace("backend/src/services/adapters/registry.ts", "export const imageAdapters", "import { toonflowImage, toonflowVideo } from '../toonflowBridge.js'\nexport const imageAdapters");
  await replace("backend/src/services/adapters/registry.ts", "  openai: new OpenAIImageAdapter(),", "  toonflow: toonflowImage,\n  openai: new OpenAIImageAdapter(),");
  await replace("backend/src/services/adapters/registry.ts", "  minimax: new MiniMaxVideoAdapter(),", "  toonflow: toonflowVideo,\n  minimax: new MiniMaxVideoAdapter(),");
  await replace("backend/src/services/generation.ts", "import { db, getInsertId, schema }", "import { toonflowRequest, assembleToonflowContext } from './toonflowBridge.js'\nimport { db, getInsertId, schema }");
  await replace("backend/src/services/generation.ts", "export async function generateImage(params: GenerateImageParams): Promise<number> {", "export async function generateImage(params: GenerateImageParams): Promise<number> {\n  params = await assembleToonflowContext(params, 'image')");
  await replace("backend/src/services/generation.ts", "export async function generateVideo(params: GenerateVideoParams): Promise<number> {", "export async function generateVideo(params: GenerateVideoParams): Promise<number> {\n  params = await assembleToonflowContext(params, 'video')");
  await replace("backend/src/services/generation.ts", "    if (type === 'image') {\n      const adapter = getImageAdapter(config.provider)", "    if (config.provider === 'toonflow') {\n      ;({ url, method, headers, body } = toonflowRequest(config, record, params))\n    } else if (type === 'image') {\n      const adapter = getImageAdapter(config.provider)");
  await replace("backend/src/services/generation.ts", "config.provider === record.provider && config.baseUrl === record.configBaseUrl", "config.provider === record.provider && (record.provider === 'toonflow' || config.baseUrl === record.configBaseUrl)");
  await replace("backend/src/services/generation.ts", "    if (task.type === 'video' && (task.taskId || task.resultUrl)) {", `    if (task.provider === 'toonflow' && task.configId) {
      const cfg = await getConfigById(task.configId)
      if (!cfg || cfg.provider !== 'toonflow') { await failTask(task.id, 'Hãy khôi phục cấu hình Toonflow đã dùng cho tác vụ này.', 'interrupted'); continue }
      if (task.taskId) {
        activeTasks.add(task.id)
        void pollTask(task, cfg, task.taskId).catch(error => failTask(task.id, safeTaskError(error), 'recovery_failed')).finally(() => activeTasks.delete(task.id))
      } else enqueueGenerationTask(task.id, task.type as TaskType, cfg, () => processTask(task.id, cfg))
      continue
    }
    if (task.type === 'video' && (task.taskId || task.resultUrl)) {`);
  const schemaPath = resolve(root, "backend/src/db/sqlite-schema.ts");
  let schema = await readFile(schemaPath, "utf8");
  schema = schema.replace("  const upgradeSeed = sqlite.prepare(UPGRADE_SQL)\n", "").replace("  const removeSeed = sqlite.prepare(REMOVE_SQL)\n", "")
    .replace(/    const legacyPrompt = LEGACY_SEED_PROMPTS\[s.value\][\s\S]*?^    }\n/m, "")
    .replace(/  for \(const \[value, prompt\] of Object.entries\(REMOVED_SEED_PROMPTS\)\) \{[\s\S]*?^  }\n/m, "");
  const presetNames: Record<string, string> = { "3D 漫剧": "Hoạt hình 3D", "日漫赛璐璐": "Hoạt hình Nhật Bản", "吉卜力手绘": "Vẽ tay kiểu Ghibli", "水彩绘本": "Truyện tranh màu nước", "美式漫画": "Truyện tranh Mỹ", "国风 2.5D": "Cổ phong Trung Hoa 2.5D", "韩系网漫": "Truyện tranh mạng Hàn Quốc", "黑白漫画": "Truyện tranh đen trắng" };
  for (const [name, translated] of Object.entries(presetNames)) schema = schema.replace(`name: '${name}'`, `name: '${translated}'`);
  const presetDescriptions: Record<string, string> = { "游戏引擎级 3D 渲染，半写实角色，当前短剧主流的 3D 漫剧质感": "Đồ họa 3D kiểu điện ảnh, nhân vật bán hiện thực.", "日式赛璐璐动画风格": "Nét viền rõ, màu rực và đổ bóng theo mảng.", "吉卜力手绘治愈风": "Vẽ tay mềm mại, màu ấm và không khí hoài niệm kiểu Ghibli.", "水彩插画质感": "Minh họa màu nước với lớp màu trong và vân giấy nhẹ.", "美式漫画粗线条风格": "Truyện tranh Mỹ với nét mực đậm, màu mạnh và tương phản cao.", "国风动画/仙侠剧质感，2.5D 半写实": "Cổ phong Trung Hoa và tiên hiệp với tạo hình bán hiện thực 2.5D.", "韩国条漫/网漫精致上色风": "Truyện tranh mạng Hàn Quốc, tô màu tinh tế và ánh sáng dịu.", "黑白漫/ Noir 高对比墨水风": "Truyện tranh đen trắng với nét mực và tương phản mạnh." };
  for (const [description, translated] of Object.entries(presetDescriptions)) schema = schema.replace(`description: '${description}'`, `description: '${translated}'`);
  await writeAtomic(schemaPath, schema);
  await replace("backend/src/index.ts", "api.route('/server-update', serverUpdate)", "api.use('/server-update/*', async (c, next) => c.req.method === 'GET' ? next() : c.json({ code: 409, message: 'Hãy cập nhật Huobao bằng tệp plugin trong Toonflow.' }, 409))\napi.route('/server-update', serverUpdate)");
  await replace("backend/src/index.ts", "api.route('/storage', storage)", "api.use('/storage/gc', c => c.json({ code: 409, message: 'Đây là kho tài nguyên dùng chung của MacFlow. Không dọn theo tham chiếu riêng của Huobao.' }, 409))\napi.route('/storage', storage)");
  for (const directory of ["backend", "frontend"]) {
    const path = resolve(root, directory, "package-lock.json");
    const lock = JSON.parse(await readFile(path, "utf8"));
    for (const value of Object.values(lock.packages ?? {}) as { resolved?: string }[]) delete value.resolved;
    await writeAtomic(path, JSON.stringify(lock));
  }
  async function localize(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) { if (entry.name !== "locales") await localize(path); continue; }
      if (!/\.(vue|ts)$/.test(entry.name) || ["vietnameseErrors.ts", "i18n.ts"].includes(entry.name)) continue;
      let source = await readFile(path, "utf8");
      if (entry.name.endsWith(".vue")) {
        // Scope display URLs at their binding boundary. Do not rewrite API JSON:
        // those paths are also saved back into projects and sent to generation.
        let scoped = false;
        source = source.replace(/:(src|href|poster)="([^"]+)"/g, (_all, name: string, value: string) => { scoped = true; return `:${name}="toonflowUrl(${value})"`; });
        if (scoped) source = source.replace(/<script setup(?: lang="ts")?>/, tag => `${tag}\nimport { toonflowUrl } from '~/composables/toonflowUrls'`);
        source = source.replaceAll('referrerpolicy="no-referrer"', 'referrerpolicy="same-origin"');
      }
      if (entry.name === "useAgent.ts") for (const [message, translated] of Object.entries(inlineDictionary)) {
        if (!/[…]|Agent 执行失败/.test(message)) continue;
        source = source.replaceAll(JSON.stringify(message), JSON.stringify(translated)).replaceAll(`'${message.replaceAll("'", "\\'")}'`, JSON.stringify(translated));
      }
      const result = transformSource(source, path, { isMessage: value => Object.hasOwn(inlineDictionary, value), module: "~/composables/inlineVietnamese" });
      if (result || source !== await readFile(path, "utf8")) await writeAtomic(path, result?.code ?? source);
    }
  }
  await localize(resolve(root, "frontend/app"));
  await writeAtomic(resolve(root, "frontend/app/composables/inlineVietnamese.ts"), inlineHelper);
  await writeAtomic(resolve(root, "frontend/app/locales/inlineVietnamese.json"), JSON.stringify(inlineDictionary));
}
