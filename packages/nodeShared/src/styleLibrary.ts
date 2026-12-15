import { createHash, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { lstat, mkdir, readFile, readdir, writeAtomic } from "@toonflow/file";
import type { StudioStyle, StudioStyleSummary } from "./studioContext";

export interface StyleLibraryHost { styleLibraryDirectory(): Promise<string> }
const key = Symbol.for("toonflow.styleLibrary.writes");
const shared = globalThis as typeof globalThis & { [key]?: Map<string, Promise<unknown>> };
const writes = shared[key] ??= new Map<string, Promise<unknown>>();
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function validId(id: unknown): asserts id is string { if (typeof id !== "string" || !idPattern.test(id)) throw new Error("Mã phong cách không hợp lệ."); }
async function readStyle(root: string, id: string): Promise<StudioStyle | undefined> {
  const path = resolve(root, `${id}.txt`);
  const info = await lstat(path).catch((cause: NodeJS.ErrnoException) => { if (cause.code !== "ENOENT") throw cause; });
  if (!info) return;
  if (!info.isFile() || info.isSymbolicLink() || info.size > 101000) throw new Error("Tệp phong cách không hợp lệ hoặc vượt quá 100 KB.");
  const bytes = await readFile(path);
  if (bytes.length > 101000) throw new Error("Tệp phong cách vượt quá giới hạn.");
  let raw: string;
  try { raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { throw new Error(`Tệp phong cách ${id}.txt không phải UTF-8 hợp lệ. Tệp gốc được giữ nguyên.`); }
  const match = /^# ([^\r\n]{1,160})\r?\n\r?\n([\s\S]*)$/.exec(raw);
  if (!match) throw new Error(`Tệp phong cách ${id}.txt sai định dạng. Tệp gốc được giữ nguyên.`);
  if (!match[2]!.trim() || Buffer.byteLength(match[2]!) > 100000) throw new Error(`Nội dung phong cách ${id}.txt trống hoặc vượt quá 100 KB.`);
  return { id, name: match[1]!, text: match[2]!, updatedAt: info.mtimeMs, revision: createHash("sha256").update(bytes).digest("hex") };
}
export function isStyleLibraryAction(action: string) { return ["styleList", "styleRead", "styleSave"].includes(action); }
export async function styleLibraryAction(action: string, args: Record<string, unknown>, host: StyleLibraryHost) {
  if (typeof host.styleLibraryDirectory !== "function") throw new Error("Hãy cập nhật server MacFlow để dùng kho phong cách chung.");
  const root = await host.styleLibraryDirectory();
  await mkdir(root, { recursive: true });
  if (action === "styleList") {
    const files = (await readdir(root)).filter(name => name.endsWith(".txt") && idPattern.test(name.slice(0, -4)));
    if (files.length > 2000) throw new Error("Kho phong cách vượt quá 2.000 tệp. Hãy quản lý thư mục styles trước khi tiếp tục.");
    const items: StudioStyleSummary[] = [];
    // Bound IO and memory on Intel Macs; never read the entire library in parallel.
    for (const name of files) { const item = await readStyle(root, name.slice(0, -4)); if (item) { const { text, ...summary } = item; items.push({ ...summary, preview: text.slice(0, 240) }); } }
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  if (action === "styleRead") { validId(args.id); const item = await readStyle(root, args.id); if (!item) throw new Error("Không còn tìm thấy phong cách đã chọn. Hãy chọn lại từ kho."); return item; }
  if (action !== "styleSave") throw new Error("Thao tác kho phong cách không hợp lệ.");
  if (typeof args.name !== "string" || !args.name.trim() || args.name.trim().length > 160 || /[\r\n]/.test(args.name)) throw new Error("Tên phong cách cần từ 1 đến 160 ký tự, trên một dòng.");
  if (typeof args.text !== "string" || !args.text.trim() || Buffer.byteLength(args.text) > 100000) throw new Error("Nội dung phong cách phải có dữ liệu và không vượt quá 100 KB.");
  const id = args.id ?? randomUUID(); validId(id);
  const name = args.name.trim(); const text = args.text;
  const next = (writes.get(root) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const previous = await readStyle(root, id);
    if (previous ? args.revision !== previous.revision : args.revision !== undefined) throw Object.assign(new Error("Phong cách đã thay đổi ở cửa sổ khác. Hãy tải lại trước khi lưu; nội dung bạn nhập vẫn được giữ."), { status: 409 });
    await writeAtomic(resolve(root, `${id}.txt`), `# ${name}\n\n${text}`, { exclusive: !previous });
    return (await readStyle(root, id))!;
  });
  writes.set(root, next);
  try { return await next; } finally { if (writes.get(root) === next) writes.delete(root); }
}
