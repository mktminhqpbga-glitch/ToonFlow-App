import messages from '../locales/inlineVietnamese.json'

export function translate(message: string, values?: Record<string, unknown>): string {
  const catalog = messages as Record<string, string>
  let text = catalog[message] ?? message
  if (text.startsWith('Provider error: ')) text = `Dịch vụ AI trả lỗi: ${text.slice(16)}`
  if (text.startsWith('Invalid request')) text = text.replace('Invalid request', 'Yêu cầu không hợp lệ')
  if (text.startsWith('Reference media URL unreachable')) text = text.replace('Reference media URL unreachable', 'Không truy cập được tài nguyên tham chiếu')
  return values ? text.replace(/\{(\d+)\}/g, (match, key) => key in values ? String(values[key] ?? '') : match) : text
}
