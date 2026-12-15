import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { constants, copyFile, createReadStream, lstat, mkdir, readdir, realpath, rename, symlink } from "@toonflow/file";

async function info(path: string) {
  try { return await lstat(path); }
  catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return; throw cause; }
}
async function digest(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
async function copyPreserving(source: string, target: string) {
  const existing = await info(target);
  if (existing && (!existing.isDirectory() || existing.isSymbolicLink())) throw new Error("Thư mục kho chung không hợp lệ. Dữ liệu Huobao cũ được giữ nguyên.");
  await mkdir(target, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const from = resolve(source, entry.name);
    const to = resolve(target, entry.name);
    if (entry.isSymbolicLink()) throw new Error("Kho Huobao cũ chứa liên kết ngoài. Hãy kiểm tra trước khi ghép vào kho chung.");
    if (entry.isDirectory()) { await copyPreserving(from, to); continue; }
    if (!entry.isFile()) throw new Error("Kho Huobao chứa tệp đặc biệt chưa được hỗ trợ.");
    try { await copyFile(from, to, constants.COPYFILE_EXCL); }
    catch (cause) {
      if ((cause as NodeJS.ErrnoException).code !== "EEXIST") throw cause;
      const destination = await lstat(to);
      if (!destination.isFile() || destination.isSymbolicLink() || destination.size !== (await lstat(from)).size || await digest(from) !== await digest(to)) throw new Error(`Kho chung đã có tệp khác cùng tên: ${entry.name}. Không ghi đè dữ liệu cũ.`);
    }
  }
}

export async function connectSharedStorage(dataDirectory: string, sharedDirectory: string) {
  await mkdir(sharedDirectory, { recursive: true });
  const target = await realpath(sharedDirectory);
  const storage = resolve(dataDirectory, "static");
  const current = await info(storage);
  if (current?.isSymbolicLink()) {
    if (await realpath(storage) !== target) throw new Error("Huobao đang liên kết với kho khác. Không tự thay đổi liên kết dữ liệu.");
    return;
  }
  if (current && !current.isDirectory()) throw new Error("Đường dẫn tài nguyên Huobao không phải thư mục.");
  if (current) await copyPreserving(storage, target);
  // Retain the original directory as a recovery copy; never overwrite it.
  const backup = `${storage}BeforeMacflow${Date.now()}${crypto.randomUUID().slice(0, 8)}`;
  if (current) await rename(storage, backup);
  try { await symlink(target, storage, "dir"); }
  catch (cause) { if (current) await rename(backup, storage); throw cause; }
}
