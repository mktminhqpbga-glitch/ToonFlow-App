import { timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { inArray } from 'drizzle-orm'
import { db, schema } from '../db/index.js'
import { hasPendingExtraction } from '../services/extraction.js'
import { hasPendingVideoPrompts } from '../services/video-prompts.js'

const lifecycle = new Hono()
let active = 0
let drainingUntil = 0

lifecycle.use('*', async (c, next) => {
  if (c.req.path === '/api/v1/macFlowUpdateStatus' || c.req.path === '/api/v1/health') return next()
  if (!c.req.path.startsWith('/api/')) return next()
  if (Date.now() < drainingUntil) return c.json({ message: 'Huobao đang cập nhật. Hãy thử lại sau một lát.' }, 503)
  active++
  try { await next() } finally { active-- }
})

lifecycle.post('/api/v1/macFlowUpdateStatus', async c => {
  const token = process.env.TOONFLOW_HUOBAO_TOKEN
  const expected = Buffer.from(`Bearer ${token ?? ''}`)
  const supplied = Buffer.from(c.req.header('authorization') ?? '')
  if (!token || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return c.json({ ready: false }, 403)
  const tasks = await db.select({ id: schema.sysTask.id }).from(schema.sysTask)
    .where(inArray(schema.sysTask.status, ['processing', 'pending', 'running'])).limit(1)
  const merges = await db.select({ id: schema.videoMerges.id }).from(schema.videoMerges)
    .where(inArray(schema.videoMerges.status, ['processing', 'pending', 'running'])).limit(1)
  const ready = active === 0 && !tasks.length && !merges.length && !hasPendingExtraction() && !hasPendingVideoPrompts()
  if (ready) drainingUntil = Date.now() + 8000
  return c.json({ ready })
})

export default lifecycle
