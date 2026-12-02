export default defineNuxtPlugin(() => {
  let current: string | undefined
  let activity = 0
  let refreshing = false
  const markActive = (event: Event) => {
    if (event.isTrusted && !document.hidden) activity = Date.now()
  }
  for (const event of ['pointerdown', 'keydown', 'input']) window.addEventListener(event, markActive, { capture: true, passive: true })
  async function refresh() {
    if (refreshing) return
    refreshing = true
    try {
      const response = await fetch('/api/macFlowUpdate', {
        cache: 'no-store', signal: AbortSignal.timeout(4000),
        headers: Date.now() - activity < 15_000 ? { 'x-macflow-active': '1' } : undefined,
      })
      if (!response.ok) return
      const { data } = await response.json()
      if (!data?.current) return
      if (current && data.current !== current) { window.location.reload(); return }
      current = data.current
    } catch { /* The server briefly disappears during an update. */ }
    finally { refreshing = false }
  }
  void refresh()
  setInterval(() => void refresh(), 5000)
})
