export class AgentSelectionError extends Error {
  constructor(readonly code: "AI_CONFIG_MISSING" | "AI_MODEL_MISSING") { super(code) }
}
export function classifyAgentError(error: unknown) {
  const visited = new Set<unknown>()
  const messages: string[] = []
  const statuses: number[] = []
  let cursor: any = error
  while (cursor && !visited.has(cursor) && visited.size < 8) {
    visited.add(cursor)
    if (cursor instanceof AgentSelectionError) return { status: 400 as const, code: cursor.code }
    if (typeof cursor === 'string') { messages.push(cursor); break }
    if (typeof cursor.message === 'string') messages.push(cursor.message)
    for (const value of [cursor.statusCode, cursor.status, cursor.response?.status]) if (Number.isInteger(value)) statuses.push(value)
    cursor = cursor.cause ?? cursor.lastError
  }
  const text = messages.join(' ').slice(0, 16000)
  if (/\bAI_CONFIG_MISSING\b/.test(text)) return { status: 400 as const, code: 'AI_CONFIG_MISSING' }
  if (/\bAI_MODEL_MISSING\b/.test(text)) return { status: 400 as const, code: 'AI_MODEL_MISSING' }
  if (statuses.includes(429) || /RESOURCE_EXHAUSTED|quota|rate.limit|too many requests|\b429\b/i.test(text)) return { status: 429 as const, code: 'AI_RATE_LIMIT' }
  if (statuses.some(s => s === 401 || s === 403) || /UNAUTHENTICATED|PERMISSION_DENIED|invalid.api.key|\b40[13]\b/i.test(text)) return { status: 403 as const, code: 'AI_AUTH' }
  if (statuses.includes(404) || /NOT_FOUND|model.{0,50}not found|\b404\b/i.test(text)) return { status: 404 as const, code: 'AI_MODEL_MISSING' }
  if (statuses.includes(504) || /timeout|timed out|deadline.exceeded/i.test(text)) return { status: 504 as const, code: 'AI_TIMEOUT' }
  if (statuses.some(s => s >= 500) || /UNAVAILABLE|overload|\b50[023]\b/i.test(text)) return { status: 503 as const, code: 'AI_UNAVAILABLE' }
  if (/failed to fetch|network|connection refused|ECONNREFUSED/i.test(text)) return { status: 502 as const, code: 'AI_NETWORK' }
  if (statuses.includes(400) || /INVALID_ARGUMENT|bad request|\b400\b/i.test(text)) return { status: 400 as const, code: 'AI_INVALID_REQUEST' }
  return { status: 502 as const, code: 'AI_AGENT_FAILED' }
}
