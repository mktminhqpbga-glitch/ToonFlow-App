/** Only presentation URLs are scoped. Stored project/media paths stay unchanged. */
export function toonflowBase(): string {
  if (typeof window === 'undefined') return '/'
  return /^\/api\/pluginPages\/proxy\/huobaoDrama\/[a-f0-9]{24}\//.exec(window.location.pathname)?.[0] || '/'
}
export function toonflowUrl<T>(value: T): T {
  if (typeof value !== 'string') return value
  const base = toonflowBase()
  if (base === '/' || value.startsWith(base)) return value
  if (/^\/?(?:static\/|api\/v1(?:\/|$))/.test(value)) return `${base}${value.replace(/^\//, '')}` as T
  return value
}
