import { resolve } from "node:path";
import { open } from "@toonflow/file";

export async function readUpdateLog(root: string, id?: string) {
  if (!id || !/^[a-f0-9-]{36}$/.test(id)) return { text: "", truncated: false, lastOutputAt: null };
  let file;
  try { file = await open(resolve(root, `${id}.log`), "r"); }
  catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return { text: "", truncated: false, lastOutputAt: null }; throw cause; }
  try {
    const info = await file.stat();
    if (!info.isFile()) throw new Error("Nhật ký cập nhật không phải tệp hợp lệ.");
    const size = Math.min(info.size, 64 * 1024);
    const buffer = Buffer.alloc(size);
    const { bytesRead } = await file.read(buffer, 0, size, info.size - size);
    let text = buffer.subarray(0, bytesRead).toString("utf8");
    if (info.size > size) text = text.slice(text.indexOf("\n") + 1);
    text = text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/\r/g, "\n")
      .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, "$1[đã ẩn]@")
      .replace(/\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)\b/g, "[đã ẩn]")
      .replace(/((?:authorization|_authToken|api[_-]?key|access[_-]?token)\s*[:=]\s*)(?:Bearer\s+)?[^\s,;]+/gi, "$1[đã ẩn]");
    return { text, truncated: info.size > size, lastOutputAt: info.mtimeMs };
  } finally { await file.close(); }
}
