import { computed, onScopeDispose, provide, ref, shallowReactive, shallowRef, watch } from "vue";
import { ElMessage } from "element-plus";
import { characterDirectory, isCharacterImage, type CharacterLibrary, type CharacterRecord } from "@toonflow/node-shared/characterReferences";
import type { StudioReference } from "@toonflow/node-shared/studioContext";
import useWorkspaceFiles from "./workspaceFiles";
import { useWorkspaceStore } from "@/stores/workspace";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const mimeExtensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  "image/avif": "avif", "image/bmp": "bmp", "image/tiff": "tiff",
};
type Entry = { name: string; path: string; type: string };
function fileError(cause: unknown, code: string) {
  return (cause as { response?: { data?: { data?: { code?: string } } } } | null)?.response?.data?.data?.code === code;
}
async function makeFolder(files: ReturnType<typeof useWorkspaceFiles>, path: string) {
  await files.mkdir(path).catch(cause => { if (!fileError(cause, "EEXIST")) throw cause; });
}
function folder(id: string) { return `${characterDirectory}/${id}`; }

export function provideCharacterLibrary() {
  const workspace = useWorkspaceStore();
  const directory = computed(() => workspace.project?.directory ?? "");
  const records = shallowRef<CharacterRecord[]>([]);
  const loading = ref(false);
  const error = ref("");
  const previews = shallowReactive(new Map<string, string>());
  const leases = new Map<string, ReturnType<ReturnType<typeof useWorkspaceFiles>["acquireUrl"]>>();
  const previewTasks = new Map<string, Promise<void>>();
  const picking = ref(false);
  const saving = ref(false);
  const savingBusy = ref(false);
  const saveError = ref("");
  const sourceImages = shallowRef<StudioReference[]>([]);
  const characterName = ref("");
  const existingId = ref("");
  let saveDirectory = "";
  let loaded = "";
  let loadRevision = 0;
  let loadingTask: Promise<void> | undefined;
  let finishPick: ((image?: StudioReference) => void) | undefined;

  function closePick(image?: StudioReference) {
    picking.value = false;
    finishPick?.(image);
    finishPick = undefined;
  }
  function clearPreviews() {
    for (const lease of leases.values()) lease.release();
    leases.clear();
    previewTasks.clear();
    previews.clear();
  }
  watch(directory, () => {
    loadRevision++;
    loaded = "";
    loading.value = false;
    loadingTask = undefined;
    records.value = [];
    error.value = "";
    clearPreviews();
    closePick();
    saving.value = false;
  }, { flush: "sync" });
  onScopeDispose(() => { clearPreviews(); closePick(); });

  function load(refresh = false): Promise<void> {
    const target = directory.value;
    if (!target || !refresh && loaded === target) return Promise.resolve();
    if (loadingTask && !refresh) return loadingTask;
    const revision = ++loadRevision;
    const files = useWorkspaceFiles(target);
    loading.value = true;
    error.value = "";
    return loadingTask = (async () => {
      try {
        const entries = await files.list(characterDirectory).then(result => result.entries).catch(cause => {
          if (fileError(cause, "ENOENT")) return [] as Entry[];
          throw cause;
        });
        const result: CharacterRecord[] = [];
        for (const entry of entries) {
          if (revision !== loadRevision) return;
          if (entry.type !== "directory" || !uuid.test(entry.name)) continue;
          const root = folder(entry.name);
          const children = (await files.list(root)).entries;
          if (!children.some(item => item.type === "file" && item.name === "character.json")) continue;
          const profile = await files.readJson<{ name?: unknown }>(`${root}/character.json`);
          if (typeof profile?.name !== "string" || !profile.name.trim()) continue;
          const name = profile.name;
          const images: StudioReference[] = [];
          for (const child of children.sort((a, b) => a.name.localeCompare(b.name))) {
            if (child.type !== "file" || !/^images[\da-f-]+\.json$/i.test(child.name)) continue;
            const group = await files.readJson<StudioReference[]>(child.path);
            if (!Array.isArray(group)) continue;
            images.push(...group.filter(image => typeof image?.path === "string" && image.path.startsWith(root + "/")
              && /^[\da-f-]+\.(jpg|png|webp|gif|avif|bmp|tiff)$/i.test(image.path.slice(root.length + 1))
              && typeof image.mimeType === "string" && Object.hasOwn(mimeExtensions, image.mimeType)));
          }
          if (images.length) result.push({ id: entry.name, name, images: images.map((image, index) => ({
            ...image, label: images.length > 1 ? `${name} · Ảnh ${index + 1}` : name,
          })) });
        }
        if (revision === loadRevision) {
          records.value = result.sort((left, right) => left.name.localeCompare(right.name, "vi"));
          loaded = target;
        }
      } catch (cause) {
        if (revision === loadRevision) error.value = cause instanceof Error ? cause.message : "Không đọc được kho nhân vật.";
      } finally {
        if (revision === loadRevision) { loading.value = false; loadingTask = undefined; }
      }
    })();
  }

  function preview(image: Pick<StudioReference, "path" | "mimeType">): Promise<void> {
    const path = image.path;
    if (!directory.value || !isCharacterImage(path) || previews.has(path)) return Promise.resolve();
    const pending = previewTasks.get(path);
    if (pending) return pending;
    const lease = useWorkspaceFiles(directory.value).acquireUrl(path, image.mimeType);
    leases.set(path, lease);
    const task = lease.url.then(url => {
      if (leases.get(path) === lease) previews.set(path, url);
    }).catch(() => {
      if (leases.get(path) === lease) { lease.release(); leases.delete(path); }
    }).finally(() => {
      if (previewTasks.get(path) === task) previewTasks.delete(path);
    });
    previewTasks.set(path, task);
    return task;
  }
  function pick() {
    if (!directory.value) return Promise.resolve(undefined);
    closePick();
    picking.value = true;
    void load(true);
    return new Promise<StudioReference | undefined>(resolve => { finishPick = resolve; });
  }
  function save(images: StudioReference[], name = "") {
    if (!directory.value || savingBusy.value) return;
    sourceImages.value = [...new Map(images.filter(image => Object.hasOwn(mimeExtensions, image.mimeType)).map(image => [image.path, image])).values()];
    if (!sourceImages.value.length) { ElMessage.error("Hãy chọn ít nhất một ảnh JPG, PNG, WebP, GIF, AVIF, BMP hoặc TIFF."); return; }
    saveDirectory = directory.value;
    characterName.value = name.trim().slice(0, 120);
    existingId.value = "";
    saveError.value = "";
    saving.value = true;
    void load();
  }

  async function commitSave() {
    if (!saving.value || savingBusy.value || saveDirectory !== directory.value) return;
    const existing = records.value.find(item => item.id === existingId.value);
    const name = existing?.name ?? characterName.value.trim();
    if (!name || name.length > 120 || existingId.value && !existing) return;
    const target = saveDirectory;
    const files = useWorkspaceFiles(target);
    const images = sourceImages.value;
    const id = existing?.id ?? crypto.randomUUID();
    const root = folder(id);
    savingBusy.value = true;
    saveError.value = "";
    const saved: StudioReference[] = [];
    const manifest = `${root}/images${Date.now()}-${crypto.randomUUID()}.json`;
    let committed = false;
    try {
      if (!existing) {
        const projectEntries = (await files.list()).entries;
        if (!projectEntries.some(entry => entry.type === "directory" && entry.name === "assets")) await makeFolder(files, "assets");
        const assets = (await files.list("assets")).entries;
        if (!assets.some(entry => entry.type === "directory" && entry.path === characterDirectory)) await makeFolder(files, characterDirectory);
        await makeFolder(files, root);
      }
      for (const image of images) {
        const path = `${root}/${crypto.randomUUID()}.${mimeExtensions[image.mimeType]}`;
        await files.copy(image.path, path);
        saved.push({ path, mimeType: image.mimeType, label: name });
      }
      // ACT: 各次追加使用独立记录，创建时最后提交角色档案。
      await files.writeJson(manifest, saved, true);
      if (!existing) await files.writeJson(`${root}/character.json`, { name }, true);
      committed = true;
      if (directory.value === target) {
        saving.value = false;
        await load(true);
        ElMessage.success(`Đã lưu ảnh cho ${name}.`);
      }
    } catch (cause) {
      if (!committed) {
        await files.remove(manifest).catch(() => {});
        await Promise.allSettled(saved.map(image => files.remove(image.path)));
      }
      if (directory.value === target) saveError.value = cause instanceof Error ? cause.message : "Không lưu được nhân vật.";
    } finally { savingBusy.value = false; }
  }

  const library: CharacterLibrary = { directory, records, loading, error, previews, load, preview, pick, save };
  provide("characterLibrary", library);
  return { library, picking, closePick, saving, savingBusy, saveError, sourceImages, characterName, existingId, commitSave };
}
