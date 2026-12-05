import { createHash } from "node:crypto";
import { resolve, dirname } from "node:path";
import { cp, mkdir, lstat, readlink, createReadStream, writeAtomic } from "@toonflow/file";
import { command, saveJson, within } from "./shared";

type SourceFile = { path: string; hash: string; mode: number };
const generatedFiles = ["plugins/dist/imageStudio.umd.js", "plugins/dist/videoStudio.umd.js", "plugins/dist/huobaoDrama.umd.js", "plugins/dist/promptLibrary.umd.js", "plugins/dist/updateLocal.js"];
export type SourceSnapshot = { directory: string; commit: string; patch: string; sourcePatch: string; stagedPatch: string; untracked: string[]; files: SourceFile[]; localChanges: boolean };
async function workingTree(directory: string) {
  const commit = await command(["git", "rev-parse", "HEAD"], directory);
  const diffOptions = ["--binary", "--no-color", "--no-relative", "--src-prefix=a/", "--dst-prefix=b/", "--no-ext-diff", "--no-textconv", "--no-renames"];
  const patch = await command(["git", "diff", ...diffOptions, "HEAD", "--"], directory, process.env, false);
  const sourcePatch = await command(["git", "diff", ...diffOptions, "HEAD", "--", ".", ...generatedFiles.map(path => `:(exclude)${path}`)], directory, process.env, false);
  const stagedPatch = await command(["git", "diff", "--cached", ...diffOptions, "HEAD", "--"], directory, process.env, false);
  const untracked = (await command(["git", "ls-files", "--others", "--exclude-standard", "-z"], directory, process.env, false)).split("\0").filter(Boolean).sort();
  return { commit, patch, sourcePatch, stagedPatch, untracked };
}
async function fileIdentity(directory: string, path: string): Promise<SourceFile> {
  const target = resolve(directory, path);
  if (!within(directory, target) || path.split(/[\\/]/).includes(".git")) throw new Error(`Đường dẫn mã nguồn không hợp lệ: ${path}`);
  const info = await lstat(target);
  const hash = createHash("sha256");
  if (info.isSymbolicLink()) hash.update(`symlink:${await readlink(target)}`);
  else if (info.isFile()) { for await (const chunk of createReadStream(target)) hash.update(chunk); }
  else throw new Error(`Không thể sao lưu loại tệp mã nguồn này: ${path}`);
  return { path, hash: hash.digest("hex"), mode: info.mode & 0o777 };
}
export async function sourceUnchanged(original: string, snapshot: SourceSnapshot) {
  const current = await workingTree(original);
  if (current.commit !== snapshot.commit || current.patch !== snapshot.patch || current.stagedPatch !== snapshot.stagedPatch || JSON.stringify(current.untracked) !== JSON.stringify(snapshot.untracked)) return false;
  for (const saved of snapshot.files) {
    let currentFile: SourceFile;
    try { currentFile = await fileIdentity(original, saved.path); }
    catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return false; throw cause; }
    if (currentFile.hash !== saved.hash || currentFile.mode !== saved.mode) return false;
  }
  return true;
}
export async function snapshotSource(original: string, directory: string, expectedCommit: string): Promise<SourceSnapshot> {
  const state = await workingTree(original);
  if (state.commit !== expectedCommit) throw new Error("Commit cục bộ đã thay đổi. Hãy kiểm tra cập nhật lại.");
  const snapshot: SourceSnapshot = { ...state, directory, files: [], localChanges: !!state.patch || !!state.stagedPatch || state.untracked.length > 0 };
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await saveJson(resolve(directory, "origin.json"), { directory: original, commit: state.commit, createdAt: Date.now() });
  await writeAtomic(resolve(directory, "tracked.patch"), state.patch, { mode: 0o600 });
  await writeAtomic(resolve(directory, "source.patch"), state.sourcePatch, { mode: 0o600 });
  await writeAtomic(resolve(directory, "staged.patch"), state.stagedPatch, { mode: 0o600 });
  for (const path of state.untracked) {
    const identity = await fileIdentity(original, path);
    const target = resolve(directory, "files", path);
    if (!within(resolve(directory, "files"), target)) throw new Error(`Đường dẫn tệp mới không hợp lệ: ${path}`);
    await mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await cp(resolve(original, path), target, { dereference: false, verbatimSymlinks: true, force: false, errorOnExist: true, preserveTimestamps: true });
    const copied = await fileIdentity(resolve(directory, "files"), path);
    if (identity.hash !== copied.hash || identity.mode !== copied.mode) throw new Error(`Tệp đang thay đổi khi sao lưu: ${path}. Hãy thử cập nhật lại.`);
    snapshot.files.push(identity);
  }
  if (!await sourceUnchanged(original, snapshot)) throw new Error("Mã nguồn đang được chỉnh sửa trong khi sao lưu. Bản đang dùng được giữ nguyên; hãy thử lại sau khi lưu xong.");
  await saveJson(resolve(directory, "manifest.json"), { commit: snapshot.commit, untracked: snapshot.untracked, files: snapshot.files, localChanges: snapshot.localChanges, regenerated: generatedFiles });
  return snapshot;
}
export async function applySourceSnapshot(stage: string, snapshot: SourceSnapshot) {
  if (!snapshot.localChanges) return;
  if (snapshot.sourcePatch) await command(["git", "apply", "--index", "--binary", "--whitespace=nowarn", resolve(snapshot.directory, "source.patch")], stage);
  for (const file of snapshot.files) {
    const source = resolve(snapshot.directory, "files", file.path);
    const identity = await fileIdentity(resolve(snapshot.directory, "files"), file.path);
    if (identity.hash !== file.hash || identity.mode !== file.mode) throw new Error(`Bản sao mã nguồn đã thay đổi: ${file.path}`);
    const target = resolve(stage, file.path);
    await mkdir(dirname(target), { recursive: true });
    await cp(source, target, { dereference: false, verbatimSymlinks: true, force: false, errorOnExist: true, preserveTimestamps: true });
  }
  for (let index = 0; index < snapshot.untracked.length; index += 200) await command(["git", "add", "--force", "--", ...snapshot.untracked.slice(index, index + 200)], stage);
  if (!await command(["git", "diff", "--cached", "--name-only", "-z"], stage)) return;
  await command(["git", "-c", "core.hooksPath=/dev/null", "-c", "user.name=Toonflow Updater", "-c", "user.email=updater@localhost", "commit", "--no-verify", "-m", "Preserve local source changes before updating"], stage);
}
