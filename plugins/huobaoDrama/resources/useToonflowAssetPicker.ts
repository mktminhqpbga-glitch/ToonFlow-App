import { ref } from 'vue'

export const assetPickerRequest = ref<{ accept: string }>()
let finish: ((file?: File) => void) | undefined
let parentOrigin: string | null = null
if (typeof window !== 'undefined') {
  parentOrigin = new URLSearchParams(window.location.search).get('toonflowOrigin')
  try { if (parentOrigin) sessionStorage.setItem('toonflowParentOrigin', parentOrigin); else parentOrigin = sessionStorage.getItem('toonflowParentOrigin') } catch {}
}
export function chooseToonflowFile(accept: string): Promise<File | undefined> {
  if (finish) return Promise.reject(new Error('Hãy hoàn tất lần chọn tài nguyên đang mở.'))
  assetPickerRequest.value = { accept }
  return new Promise(resolve => { finish = resolve })
}
export function finishToonflowFile(file?: File) { finish?.(file); finish = undefined; assetPickerRequest.value = undefined }
export async function chooseFromToonflow(): Promise<File | undefined> {
  const origin = parentOrigin
  if (!origin || window.parent === window) throw new Error('Hãy mở Huobao từ menu Toonflow để chọn tài nguyên dùng chung.')
  const id = crypto.randomUUID()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(new Error('Đã hết thời gian chọn tài nguyên.')) }, 300000)
    function receive(event: MessageEvent) {
      if (event.source !== window.parent || event.origin !== origin || event.data?.type !== 'toonflow:assets-picked' || event.data.id !== id) return
      clearTimeout(timer); window.removeEventListener('message', receive)
      if (event.data.error) reject(new Error(event.data.error))
      else resolve(event.data.files?.[0] instanceof File ? event.data.files[0] : undefined)
    }
    window.addEventListener('message', receive)
    window.parent.postMessage({ type: 'toonflow:pick-assets', id, accept: assetPickerRequest.value?.accept || 'image/*' }, origin)
  })
}
