import { db, schema } from '../db/index.js'
import { eq, and, lt, desc } from 'drizzle-orm'
import type { AIConfig, ImageGenerationRecord, VideoGenerationRecord } from '../services/adapters/types.js'

const origin = process.env.TOONFLOW_BRIDGE_ORIGIN!
const token = process.env.TOONFLOW_BRIDGE_TOKEN!
async function call(path: string, body?: unknown) {
  const response = await fetch(`${origin}${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error?.message || 'Không kết nối được dịch vụ Toonflow.')
  return result
}
export async function seedToonflowModels() {
  const { models, selected } = await call('/models')
  for (const type of ['text', 'image', 'video']) {
    const group = models.filter((item: any) => item.type === type)
    for (const row of db.select().from(schema.aiServiceConfigs).where(eq(schema.aiServiceConfigs.serviceType, type)).all()) {
      if (row.name.startsWith('[Toonflow] ')) await db.update(schema.aiServiceConfigs).set({ priority: 0, isActive: false }).where(eq(schema.aiServiceConfigs.id, row.id))
    }
    for (const item of group) {
      const stamp = new Date().toISOString()
      const name = `[Toonflow] ${item.providerLabel} · ${item.label}`
      const existing = db.select().from(schema.aiServiceConfigs).where(and(eq(schema.aiServiceConfigs.serviceType, type), eq(schema.aiServiceConfigs.model, JSON.stringify([item.bridgeId])))).all().find(row => row.name.startsWith('[Toonflow] '))
      const preferred = (selected[type] || group[0]?.bridgeId) === item.bridgeId
      const values = { provider: type === 'text' ? 'openai' : 'toonflow', name, baseUrl: origin, apiKey: token, model: JSON.stringify([item.bridgeId]), isActive: true, priority: preferred ? 100 : 0, updatedAt: stamp }
      if (existing) await db.update(schema.aiServiceConfigs).set(values).where(eq(schema.aiServiceConfigs.id, existing.id))
      else await db.insert(schema.aiServiceConfigs).values({ ...values, serviceType: type, createdAt: stamp })
    }
  }
}
export async function seedToonflowStyles() {
  const styles = await call('/styles')
  for (const item of styles) {
    const value = `macflow:${item.id}`
    const existing = db.select().from(schema.stylePresets).where(eq(schema.stylePresets.value, value)).get()
    const stamp = new Date().toISOString()
    const values = { name: item.name, prompt: item.text, description: 'Kho phong cách chung của MacFlow', updatedAt: stamp }
    if (existing) { if (existing.name !== item.name || existing.prompt !== item.text) await db.update(schema.stylePresets).set(values).where(eq(schema.stylePresets.id, existing.id)) }
    else await db.insert(schema.stylePresets).values({ ...values, value, isActive: true, sortOrder: 100, createdAt: stamp })
  }
}
class ToonflowAdapter {
  provider = 'toonflow'
  constructor(private kind: 'image' | 'video') {}
  buildGenerateRequest(config: AIConfig, record: ImageGenerationRecord | VideoGenerationRecord) {
    return { url: `${origin}/media/${this.kind}`, method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: { ...record, model: record.model || config.model } }
  }
  parseGenerateResponse(result: any) { return { isAsync: true, taskId: result.taskId } }
  buildPollRequest(_config: AIConfig, taskId: string) { return { url: `${origin}/media/tasks/${taskId}`, method: 'GET', headers: { authorization: `Bearer ${token}` }, body: undefined } }
  parsePollResponse(result: any) { return result }
  extractImageUrl(result: any) { return result.imageUrl || null }
  extractImageBase64() { return null }
  extractVideoUrl(result: any) { return result.videoUrl || null }
}
export const toonflowImage = new ToonflowAdapter('image')
export const toonflowVideo = new ToonflowAdapter('video')
export function toonflowRequest(config: AIConfig, record: any, params: any) {
  return (record.type === 'image' ? toonflowImage : toonflowVideo).buildGenerateRequest(config, { ...record, ...params })
}

export async function assembleToonflowContext(params: any, type: 'image' | 'video') {
  const board = params.storyboardId ? db.select().from(schema.storyboards).where(eq(schema.storyboards.id, params.storyboardId)).get() : undefined
  const episode = board ? db.select().from(schema.episodes).where(eq(schema.episodes.id, board.episodeId)).get() : undefined
  let dramaId = params.dramaId || episode?.dramaId
  if (!dramaId && params.characterId) dramaId = db.select().from(schema.characters).where(eq(schema.characters.id, params.characterId)).get()?.dramaId
  if (!dramaId && params.sceneId) dramaId = db.select().from(schema.scenes).where(eq(schema.scenes.id, params.sceneId)).get()?.dramaId
  if (!dramaId && params.propId) dramaId = db.select().from(schema.props).where(eq(schema.props.id, params.propId)).get()?.dramaId
  const drama = dramaId ? db.select().from(schema.dramas).where(eq(schema.dramas.id, dramaId)).get() : undefined
  const style = drama?.style ? db.select().from(schema.stylePresets).where(eq(schema.stylePresets.value, drama.style)).get() : undefined
  const sharedStyle = style?.value.startsWith('macflow:') ? await call(`/styles/${style.value.slice(8)}`) : undefined
  const settings = await call('/settings')
  const descriptions: string[] = []
  const references: { label: string; path: string }[] = []
  if (board) {
    descriptions.push(`PHÂN CẢNH\n${JSON.stringify(board)}`)
    const bound = db.select().from(schema.storyboardCharacters).where(eq(schema.storyboardCharacters.storyboardId, board.id)).all()
    for (const binding of bound) {
      const character = db.select().from(schema.characters).where(eq(schema.characters.id, binding.characterId)).get()
      if (!character) continue
      const look = binding.stylingId ? db.select().from(schema.characterStylings).where(eq(schema.characterStylings.id, binding.stylingId)).get() : undefined
      descriptions.push(`NHÂN VẬT ${character.name}\n${JSON.stringify({ description: character.description, appearance: character.appearance, styling: look?.styling || character.styling, prompt: look?.finalPrompt || character.finalPrompt })}`)
      const image = look?.imageUrl || character.imageUrl
      if (image) references.push({ label: `Nhân vật ${character.name}${look ? `, tạo hình ${look.name}` : ''}`, path: image })
    }
    if (board.sceneId) {
      const scene = db.select().from(schema.scenes).where(eq(schema.scenes.id, board.sceneId)).get()
      if (scene) { descriptions.push(`BỐI CẢNH\n${JSON.stringify(scene)}`); if (scene.imageUrl) references.push({ label: 'Bối cảnh', path: scene.imageUrl }) }
    }
    for (const binding of db.select().from(schema.storyboardProps).where(eq(schema.storyboardProps.storyboardId, board.id)).all()) {
      const prop = db.select().from(schema.props).where(eq(schema.props.id, binding.propId)).get()
      if (prop) { descriptions.push(`ĐẠO CỤ ${prop.name}\n${JSON.stringify(prop)}`); if (prop.imageUrl) references.push({ label: `Đạo cụ ${prop.name}`, path: prop.imageUrl }) }
    }
    const frame = board.firstFrameImage || board.composedImage
    if (frame && type === 'video') references.push({ label: 'Ảnh phân cảnh hiện tại', path: frame })
    const previous = board.sceneId ? db.select().from(schema.storyboards).where(and(eq(schema.storyboards.episodeId, board.episodeId), lt(schema.storyboards.storyboardNumber, board.storyboardNumber))).orderBy(desc(schema.storyboards.storyboardNumber)).limit(1).get() : undefined
    if (previous && previous.sceneId === board.sceneId) {
      const image = previous.lastFrameImage || previous.composedImage || previous.firstFrameImage
      if (image) { references.push({ label: 'Ảnh cảnh trước trong cùng bối cảnh, dùng để giữ tính liên tục', path: image }); descriptions.push(`CẢNH TRƯỚC\n${JSON.stringify({ description: previous.description, result: previous.result, atmosphere: previous.atmosphere })}`) }
    }
  }
  if (params.stylingId) {
    const look = db.select().from(schema.characterStylings).where(eq(schema.characterStylings.id, params.stylingId)).get()
    if (look) descriptions.push(`TẠO HÌNH ĐƯỢC CHỌN (ưu tiên trang phục và chi tiết tạo hình này, giữ danh tính nhân vật)\n${JSON.stringify(look)}`)
  }
  for (const [table, id, label] of [[schema.characters, params.characterId, 'NHÂN VẬT'], [schema.scenes, params.sceneId, 'BỐI CẢNH'], [schema.props, params.propId, 'ĐẠO CỤ']] as const) {
    if (!id) continue
    const item = db.select().from(table).where(eq(table.id, id)).get()
    if (item) descriptions.push(`${label}\n${JSON.stringify(item)}`)
  }
  const original = params.prompt
  const list = [...new Map(references.map(item => [item.path, item])).values()]
  const supplied: string[] = type === 'image' ? params.referenceImages || [] : params.referenceImageUrls || []
  const all = [...new Set([...list.map(item => item.path), ...supplied])]
  if (type === 'image') params.referenceImages = all
  else params.referenceImageUrls = all
  const mapping = all.map((path, index) => `Ảnh ${index + 1}: ${list.find(item => item.path === path)?.label || 'Ảnh người dùng cung cấp'}`).join('\n')
  const projectStyle = sharedStyle?.text || style?.prompt || ''
  const styleText = sharedStyle?.id === settings.styleId ? settings.style : [projectStyle, settings.style].filter(Boolean).join('\n\n')
  params.prompt = `Đọc toàn bộ tài liệu bên dưới trước khi thực hiện yêu cầu. Mỗi tác vụ là cuộc trò chuyện mới, không có trí nhớ từ tác vụ trước. Tạo trực tiếp sản phẩm hoàn chỉnh.\n\nTÀI LIỆU PHONG CÁCH\n${styleText}\n\nNGỮ CẢNH DỰ ÁN\n${descriptions.join('\n\n')}\n\nDANH SÁCH ẢNH THAM CHIẾU\n${mapping}\n\nYÊU CẦU Ở BƯỚC NÀY\n${type === 'image' ? settings.imageInstructions || '' : settings.videoInstructions || ''}\n\nPROMPT GỐC\n${original}`
  return params
}
