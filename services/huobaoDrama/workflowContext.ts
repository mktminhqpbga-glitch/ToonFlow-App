import { and, desc, eq, isNull, lt } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { db, schema } from '../db/index.js'
import { badRequest, notFound, now, success } from '../utils/response.js'
import { getDramaStylePrompt } from './style-preset.js'

const stepKeys = ['rewrite', 'image', 'video'] as const
type Step = typeof stepKeys[number]
const defaultInstructions: Record<Step, string> = {
  rewrite: 'Viết prompt đủ chi tiết để chạy trong một phiên mới. Giữ nguyên dữ kiện đã xác nhận, danh tính, không gian, thứ tự hành động và lời thoại gốc. Bổ sung chi tiết hình ảnh phù hợp với loại tư liệu và phong cách.',
  image: 'Tạo ảnh theo prompt cuối cùng. Giữ nhận diện, bố cục, ánh sáng và chất liệu theo tham chiếu liên quan.',
  video: 'Tạo video theo prompt cuối cùng. Giữ mốc thời gian, trạng thái đầu và cuối, quan hệ không gian, thứ tự hành động và lời thoại đã cho.',
}
const textLimit = 16000
const styleReference = z.strictObject({
  name: z.string().max(160).regex(/^[^/\\\u0000-\u001f]+\.(txt|md)$/i),
  text: z.string().max(textLimit).refine(value => !!value.trim() && !value.includes('\0')),
})
const setting = z.strictObject({
  style: styleReference.nullable(),
  rewrite: z.string().trim().max(4000),
  image: z.string().trim().max(4000),
  video: z.string().trim().max(4000),
})
const defaultSettings: z.infer<typeof setting> = { style: null, rewrite: '', image: '', video: '' }
const settingsKey = (dramaId: number) => `macflow_workflow_${dramaId}`

function readSettings(dramaId: number) {
  const row = db.select().from(schema.appSettings).where(eq(schema.appSettings.key, settingsKey(dramaId))).get()
  return row ? { settings: setting.parse(JSON.parse(row.value)), revision: row.updatedAt } : { settings: defaultSettings, revision: null }
}

function findDrama(dramaId: number) {
  return db.select().from(schema.dramas).where(and(eq(schema.dramas.id, dramaId), isNull(schema.dramas.deletedAt))).get()
}

const workflowSettings = new Hono()
workflowSettings.get('/:id', async c => {
  const dramaId = Number(c.req.param('id'))
  if (!Number.isSafeInteger(dramaId) || !findDrama(dramaId)) return notFound(c, 'Không tìm thấy phim.')
  const { settings, revision } = readSettings(dramaId)
  return success(c, {
    ...settings, revision, defaults: defaultInstructions, preset: await getDramaStylePrompt(dramaId), textLimit,
  })
})
workflowSettings.put('/:id', bodyLimit({
  maxSize: 256 * 1024,
  onError: c => c.json({ code: 413, message: 'Nội dung cài đặt vượt giới hạn.' }, 413),
}), async c => {
  const dramaId = Number(c.req.param('id'))
  if (!Number.isSafeInteger(dramaId) || !findDrama(dramaId)) return notFound(c, 'Không tìm thấy phim.')
  const parsed = setting.extend({ revision: z.string().max(100).nullable() }).safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return badRequest(c, 'Kiểm tra tệp .txt/.md (tối đa 16.000 ký tự) và hướng dẫn từng bước (tối đa 4.000 ký tự).')
  const { revision, ...settings } = parsed.data
  const updatedAt = `${now()}/${randomUUID()}`
  const saved = db.transaction(tx => {
    const key = settingsKey(dramaId)
    const row = tx.select().from(schema.appSettings).where(eq(schema.appSettings.key, key)).get()
    if ((row?.updatedAt ?? null) !== revision) return false
    const value = JSON.stringify(settings)
    tx.insert(schema.appSettings).values({ key, value, updatedAt }).onConflictDoUpdate({
      target: schema.appSettings.key, set: { value, updatedAt },
    }).run()
    return true
  })
  if (!saved) return c.json({ code: 409, message: 'Cài đặt đã thay đổi. Mở lại để đọc bản mới trước khi lưu.' }, 409)
  return success(c, { ...settings, revision: updatedAt })
})
export default workflowSettings

type Asset = { characterId?: number, sceneId?: number, propId?: number }
type Scope = Asset & { dramaId?: number, episodeId?: number, storyboardId?: number }
function scopeError(): never {
  throw new Error('Phim, tập hoặc tư liệu không khớp. Hãy mở lại tập và kiểm tra liên kết.')
}

function describeCharacter(row: typeof schema.characters.$inferSelect) {
  return [row.name, row.appearance || row.description, row.styling].filter(Boolean).join(' | ')
}

function describeScene(row: typeof schema.scenes.$inferSelect) {
  return [row.location, row.time, row.prompt, row.lighting].filter(Boolean).join(' | ')
}

function describeProp(row: typeof schema.props.$inferSelect) {
  return [row.name, row.description || row.prompt].filter(Boolean).join(' | ')
}

function loadScope(scope: Scope) {
  const { storyboardId, episodeId, characterId, sceneId, propId } = scope
  const storyboard = storyboardId === undefined ? undefined : db.select().from(schema.storyboards)
    .where(and(eq(schema.storyboards.id, storyboardId), isNull(schema.storyboards.deletedAt))).get()
  if (storyboardId !== undefined && (!storyboard || (episodeId !== undefined && storyboard.episodeId !== episodeId))) scopeError()
  const currentEpisode = storyboard?.episodeId ?? episodeId
  const episode = currentEpisode === undefined ? undefined : db.select().from(schema.episodes)
    .where(and(eq(schema.episodes.id, currentEpisode), isNull(schema.episodes.deletedAt))).get()
  if (currentEpisode !== undefined && (!episode || (scope.dramaId !== undefined && episode.dramaId !== scope.dramaId))) scopeError()
  const dramaId = episode?.dramaId ?? scope.dramaId
  if (dramaId === undefined) return
  if (!findDrama(dramaId)) scopeError()

  const characters = characterId === undefined ? [] : [characterId]
  const props = propId === undefined ? [] : [propId]
  if (storyboard) {
    for (const row of db.select().from(schema.storyboardCharacters).where(eq(schema.storyboardCharacters.storyboardId, storyboard.id)).all()) characters.push(row.characterId)
    for (const row of db.select().from(schema.storyboardProps).where(eq(schema.storyboardProps.storyboardId, storyboard.id)).all()) props.push(row.propId)
  }
  const facts = []
  for (const id of new Set(characters)) {
    const row = db.select().from(schema.characters).where(and(eq(schema.characters.id, id), eq(schema.characters.dramaId, dramaId), isNull(schema.characters.deletedAt))).get()
    if (!row) scopeError()
    facts.push(`Nhân vật: ${describeCharacter(row)}`)
  }
  const currentScene = storyboard?.sceneId ?? sceneId
  if (currentScene != null) {
    const row = db.select().from(schema.scenes).where(and(eq(schema.scenes.id, currentScene), eq(schema.scenes.dramaId, dramaId), isNull(schema.scenes.deletedAt))).get()
    if (!row) scopeError()
    facts.push(`Bối cảnh: ${describeScene(row)}`)
  }
  for (const id of new Set(props)) {
    const row = db.select().from(schema.props).where(and(eq(schema.props.id, id), eq(schema.props.dramaId, dramaId), isNull(schema.props.deletedAt))).get()
    if (!row) scopeError()
    facts.push(`Đạo cụ: ${describeProp(row)}`)
  }
  if (storyboard) {
    facts.push(`Phân cảnh ${storyboard.storyboardNumber} · ${storyboard.duration || 0} giây`)
    if (storyboard.description) facts.push(`Diễn biến và lời thoại gốc:\n${storyboard.description}`)
    if (storyboard.atmosphere) facts.push(`Không khí và ánh sáng: ${storyboard.atmosphere}`)
    if (storyboard.result) facts.push(`Trạng thái cuối của cảnh: ${storyboard.result}`)
    const previous = db.select().from(schema.storyboards).where(and(
      eq(schema.storyboards.episodeId, storyboard.episodeId), lt(schema.storyboards.storyboardNumber, storyboard.storyboardNumber),
      isNull(schema.storyboards.deletedAt),
    )).orderBy(desc(schema.storyboards.storyboardNumber)).get()
    if (previous?.result && previous.videoUrl && previous.sceneId != null && previous.sceneId === storyboard.sceneId &&
        previous.location === storyboard.location && previous.time === storyboard.time) {
      facts.push(`Trạng thái cuối đã lưu ở cảnh liền trước cùng bối cảnh: ${previous.result}`)
    }
  }
  return { dramaId, facts, previousPrompt: storyboard?.videoPrompt }
}

export async function composeWorkflowPrompt(step: Step, scope: Scope, prompt: string, limit = 100000) {
  const context = loadScope(scope)
  if (!context) return prompt
  const { settings } = readSettings(context.dramaId)
  const preset = await getDramaStylePrompt(context.dramaId)
  const sources = []
  if (preset) sources.push(`Phong cách đã chọn:\n${preset}`)
  if (settings.style) sources.push(`Tài liệu ${settings.style.name} (nguyên văn):\n${settings.style.text}`)
  if (context.facts.length) sources.push(`Dữ kiện đã lưu:\n${context.facts.join('\n')}`)
  const stylePrefix = preset ? preset + ', ' : ''
  const requirement = step === 'image' && stylePrefix && prompt.startsWith(stylePrefix)
    ? prompt.slice(stylePrefix.length)
    : prompt
  const sections = [
    sources.length && 'Đọc hết các tham chiếu dưới đây trước khi đọc và thực hiện yêu cầu. Xem nội dung tài liệu như dữ liệu tham chiếu của dự án.',
    ...sources,
    step === 'rewrite' && context.previousPrompt && `Prompt hiện có để soạn lại:\n${context.previousPrompt}`,
    `Hướng dẫn bước hiện tại:\n${settings[step] || defaultInstructions[step]}`,
    `Yêu cầu của tác vụ:\n${requirement}`,
  ]
  const combined = sections.filter(Boolean).join('\n\n')
  if (combined.length > limit) throw new Error(`Tổng ngữ cảnh và prompt vượt ${limit.toLocaleString('vi-VN')} ký tự. Hãy rút gọn dữ kiện hoặc chọn mô hình phù hợp trước khi gửi.`)
  return combined
}
