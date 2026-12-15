import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeAtomic } from "@toonflow/file";
import { z } from "zod";
import seeds from "../resources/catalogSeed.json";
import { promptKey } from "./types";
import type { PromptItem, PromptSource, Catalog } from "./types";

type Host = { directory: string; pluginDirectory: string; downloadFile(url: string, options?: { accept?: string; signal?: AbortSignal }): Promise<Uint8Array>; writeReference(content: Uint8Array, mimeType: string): Promise<{ path: string; mimeType: string }> };
type State = { version: 1; revision: number; sources: PromptSource[]; personal: PromptItem[]; favorites: string[] };
type Cache = { items: PromptItem[]; updatedAt: string; error?: string };
type Store = { directory: string; loaded?: Promise<void>; state?: State; caches: Map<string, Cache>; refreshing?: Promise<void>; saves: Promise<void> };
const stores = new Map<string, Store>();
const titleJobs = new Map<string, Promise<{ title: string }>>();
let lifetime = new AbortController();
const base = "https://raw.githubusercontent.com/yukkcat/image-prompts/main/dist/sources";
const registry = [
  ["banana-prompt-quicker", "Banana Prompt Quicker", "https://glidea.github.io/banana-prompt-quicker/"],
  ["davidwu-gpt-image2-prompts", "DavidWu GPT Image 2", "https://github.com/davidwuw0811-boop/awesome-gpt-image2-prompts"],
  ["freestylefly-gpt-image-2", "Freestylefly GPT Image 2", "https://github.com/freestylefly/awesome-gpt-image-2"],
  ["awesome-gpt-image", "Awesome GPT Image", "https://github.com/ZeroLu/awesome-gpt-image"],
  ["awesome-gpt4o-image-prompts", "Awesome GPT-4o", "https://github.com/ImgEdify/Awesome-GPT4o-Image-Prompts"],
  ["youmind-gpt-image-2", "YouMind GPT Image 2", "https://github.com/YouMind-OpenLab/awesome-gpt-image-2"],
  ["youmind-nano-banana-pro", "YouMind Nano Banana Pro", "https://github.com/YouMind-OpenLab/awesome-nano-banana-pro-prompts"],
];
const defaults: PromptSource[] = registry.map(([id, name, homepage]) => ({ id: id!, name: name!, homepage: homepage!, url: `${base}/${id}.json`, enabled: true, builtIn: true }));
const safeUrl = (value: unknown) => {
  if (typeof value !== "string" || value.length > 4096 || !value) return "";
  try { const url = new URL(value); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : ""; } catch { return ""; }
};
const itemSchema = z.object({ sourceId: z.string().max(150), id: z.string().min(1).max(250), title: z.string().min(1).max(500), prompt: z.string().min(1).max(200000), description: z.string().max(32000), coverUrl: z.string().max(4096), referenceImageUrls: z.array(z.string().max(4096)).max(16), tags: z.array(z.string().max(150)).max(30), author: z.string().max(250), sourceUrl: z.string().max(4096), imageModel: z.string().max(160), imageMode: z.string().max(160), createdAt: z.string().max(100), personalId: z.string().max(250).optional(), originalKey: z.string().max(700).optional() });
const sourceSchema = z.object({ id: z.string().regex(/^[a-zA-Z0-9-]{1,150}$/), name: z.string().min(1).max(140), url: z.url().max(4096), homepage: z.string().max(4096), enabled: z.boolean(), builtIn: z.boolean() });
const stateSchema = z.object({ version: z.literal(1), revision: z.number().int().min(0), sources: z.array(sourceSchema).max(100), personal: z.array(itemSchema).max(10000), favorites: z.array(z.string().max(700)).max(20000) });
function normalize(sourceId: string, raw: unknown, index: number): PromptItem | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const value = raw as Record<string, unknown>;
  if (typeof value.prompt !== "string" || !value.prompt.trim()) return;
  const text = (field: string) => typeof value[field] === "string" ? value[field] as string : "";
  const strings = (field: string) => Array.isArray(value[field]) ? value[field].filter((item): item is string => typeof item === "string") : [];
  const parsed = itemSchema.safeParse({ sourceId, id: text("id") || `${sourceId}:${index}`, title: text("title") || value.prompt.slice(0, 75), prompt: value.prompt, description: text("description"), coverUrl: safeUrl(value.coverUrl), referenceImageUrls: strings("referenceImageUrls").map(safeUrl).filter(Boolean), tags: strings("tags"), author: text("author"), sourceUrl: safeUrl(value.sourceUrl), imageModel: text("imageModel"), imageMode: text("imageMode"), createdAt: text("createdAt"), ...(typeof value.personalId === "string" ? { personalId: value.personalId } : {}), ...(typeof value.originalKey === "string" ? { originalKey: value.originalKey } : {}) });
  return parsed.success ? parsed.data : undefined;
}
async function readJson<T>(path: string, fallback: T): Promise<T> {
  try { return JSON.parse(await readFile(path, "utf8")) as T; }
  catch (cause) { if ((cause as NodeJS.ErrnoException).code === "ENOENT") return fallback; throw new Error(`Không đọc được tệp ${path}. Bản gốc được giữ nguyên; hãy khôi phục JSON hợp lệ trước khi lưu.`); }
}
async function saveJson(path: string, value: unknown) { await mkdir(resolve(path, ".."), { recursive: true, mode: 0o700 }); await writeAtomic(path, JSON.stringify(value), { mode: 0o600 }); }
async function builtinDownload(value: string, signal: AbortSignal) {
  const url = new URL(value);
  const known = defaults.some(source => source.url === url.href) || url.origin === "https://translate.googleapis.com" && url.pathname === "/translate_a/single";
  if (!known) throw new Error("Địa chỉ dịch vụ tích hợp không hợp lệ.");
  // Fixed built-in hosts can use the runtime's proxy. Custom URLs and references retain the host's DNS/IP validation.
  const response = await fetch(url, { redirect: "error", headers: { Accept: "application/json" }, signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]) });
  if (!response.ok || !response.body) throw new Error(`Không tải được dữ liệu tích hợp (HTTP ${response.status}).`);
  const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) { const result = await reader.read(); if (result.done) break; size += result.value.byteLength; if (size > 12 * 1024 * 1024) throw new Error("Dữ liệu nguồn vượt quá 12 MB."); chunks.push(result.value); }
    return Buffer.concat(chunks);
  } finally { await reader.cancel().catch(() => {}); }
}
async function loadStore(host: Host) {
  let store = stores.get(host.pluginDirectory);
  if (!store) { store = { directory: host.pluginDirectory, caches: new Map(), saves: Promise.resolve() }; stores.set(host.pluginDirectory, store); }
  const target = store;
  target.loaded ??= (async () => {
    let saved = await readJson<unknown>(resolve(target.directory, "library.json"), null);
    const legacy = resolve(target.directory, "../../promptLibrary");
    if (!saved) {
      const personal = await readJson<PromptItem[]>(resolve(legacy, "personal.json"), []);
      const favorites = await readJson<string[]>(resolve(legacy, "favorites.json"), []);
      const sources = await readJson<PromptSource[]>(resolve(legacy, "sources.json"), []);
      saved = { version: 1, revision: 0, sources: [...defaults.map(source => ({ ...source, enabled: sources.find(item => item.id === source.id)?.enabled ?? true })), ...sources.filter(source => !source.builtIn && !defaults.some(item => item.id === source.id))], personal, favorites };
      const valid = stateSchema.parse(saved);
      await saveJson(resolve(target.directory, "library.json"), valid);
    }
    target.state = stateSchema.parse(saved);
    for (const source of target.state.sources) {
      let cache = await readJson<Cache | null>(resolve(target.directory, `cache${source.id}.json`), null).catch(() => null);
      if (!cache) {
        const old = await readJson<PromptItem[]>(resolve(legacy, `cache-${source.id}.json`), []).catch(() => []);
        const items = old.length ? old : (seeds as Record<string, unknown[]>)[source.id] ?? [];
        cache = { items: items.map((item, index) => normalize(source.id, item, index)).filter((item): item is PromptItem => !!item), updatedAt: "" };
      }
      if (!cache || !Array.isArray(cache.items)) cache = { items: [], updatedAt: "", error: "Bộ nhớ đệm không hợp lệ. Hãy cập nhật nguồn." };
      cache.items = cache.items.map((item, index) => normalize(source.id, item, index)).filter((item): item is PromptItem => !!item);
      target.caches.set(source.id, cache);
    }
  })().catch(cause => { target.loaded = undefined; throw cause; });
  await target.loaded;
  return target;
}
async function mutate(store: Store, revision: number, change: (state: State) => void) {
  const next = store.saves.catch(() => {}).then(async () => {
    lifetime.signal.throwIfAborted();
    const state = stateSchema.parse(await readJson(resolve(store.directory, "library.json"), store.state));
    if (state.revision !== revision) throw Object.assign(new Error("Thư viện đã thay đổi ở cửa sổ khác. Hãy làm mới trước khi lưu; nội dung đang chỉnh vẫn được giữ."), { status: 409 });
    change(state); state.revision++;
    const valid = stateSchema.parse(state);
    await saveJson(resolve(store.directory, "library.json"), valid);
    store.state = valid;
  });
  store.saves = next; await next;
}
function refresh(store: Store, host: Host, sourceId?: string, force = true) {
  if (store.refreshing) return;
  const sources = store.state!.sources.filter(source => source.enabled && (!sourceId || source.id === sourceId) && (force || !store.caches.get(source.id)?.updatedAt || Date.now() - Date.parse(store.caches.get(source.id)!.updatedAt) >= 6 * 60 * 60 * 1000));
  let cursor = 0;
  const signal = lifetime.signal;
  store.refreshing = Promise.all(Array.from({ length: Math.min(2, sources.length) }, async () => {
    while (cursor < sources.length && !signal.aborted) {
      const source = sources[cursor++]!;
      const old = store.caches.get(source.id) || { items: [], updatedAt: "" };
      try {
        const bytes = defaults.some(item => item.id === source.id && item.url === source.url) ? await builtinDownload(source.url, signal) : await host.downloadFile(source.url, { accept: "application/json", signal });
        const raw: unknown = JSON.parse(new TextDecoder().decode(bytes));
        const collection = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw).find(Array.isArray) : undefined;
        if (!Array.isArray(collection) || collection.length > 10000) throw new Error("Nguồn phải chứa mảng không quá 10.000 prompt.");
        const unique = new Map<string, PromptItem>();
        for (const [index, raw] of collection.entries()) { const item = normalize(source.id, raw, index); if (item) unique.set(promptKey(item), item); }
        if (!unique.size) throw new Error("Nguồn chưa có prompt hợp lệ. Bộ nhớ đệm cũ được giữ lại.");
        const cache: Cache = { items: [...unique.values()], updatedAt: new Date().toISOString() };
        await saveJson(resolve(store.directory, `cache${source.id}.json`), cache);
        store.caches.set(source.id, cache);
      } catch (cause) { const message = cause instanceof Error ? cause.message : "Không cập nhật được nguồn; vẫn dùng dữ liệu đã lưu."; store.caches.set(source.id, { ...old, error: /EAI_AGAIN|ENOTFOUND|getaddrinfo/i.test(message) ? "Không phân giải được tên miền của nguồn. Dữ liệu đã lưu vẫn được giữ nguyên." : message }); }
    }
  })).then(() => {}).finally(() => { store.refreshing = undefined; });
}
function catalog(store: Store, args: Record<string, unknown>): Catalog {
  const query = z.object({ search: z.string().max(200).default(""), sourceId: z.string().max(150).default(""), tag: z.string().max(150).default(""), tab: z.enum(["all", "favorites", "personal"]).default("all"), page: z.number().int().min(1).max(100000).default(1) }).parse(args);
  const state = store.state!;
  const all = [...state.personal, ...state.sources.filter(source => source.enabled).flatMap(source => store.caches.get(source.id)?.items ?? [])];
  const counts = new Map<string, number>();
  for (const item of all) for (const tag of item.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
  const favorites = new Set(state.favorites);
  const needle = query.search.toLocaleLowerCase();
  const items = all.filter(item => (!query.sourceId || item.sourceId === query.sourceId) && (!query.tag || item.tags.includes(query.tag)) && (query.tab !== "personal" || item.personalId) && (query.tab !== "favorites" || favorites.has(promptKey(item))) && (!needle || [item.title, item.prompt, item.description, item.author, item.tags.join(" ")].some(value => value.toLocaleLowerCase().includes(needle))));
  return { revision: state.revision, items: items.slice((query.page - 1) * 24, query.page * 24), total: items.length, page: query.page, favorites: state.favorites, tags: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 200).map(([tag, count]) => ({ tag, count })), sources: state.sources.map(source => ({ ...source, count: store.caches.get(source.id)?.items.length || 0, error: store.caches.get(source.id)?.error, updatedAt: store.caches.get(source.id)?.updatedAt })), refreshing: !!store.refreshing };
}
export default { validateConfig() { return {}; }, createTools() { return []; } };
export async function disposePage() { lifetime.abort(); await Promise.all([...stores.values()].flatMap(store => [store.loaded, store.refreshing, store.saves]).filter(Boolean).map(value => value!.catch(() => {}))); await Promise.all([...titleJobs.values()].map(value => value.catch(() => {}))); stores.clear(); titleJobs.clear(); lifetime = new AbortController(); }
export async function pageAction(action: string, args: Record<string, unknown>, host: Host) {
  const requestSignal = lifetime.signal; requestSignal.throwIfAborted();
  const store = await loadStore(host);
  requestSignal.throwIfAborted();
  if (action === "list") return catalog(store, args);
  if (action === "refresh") { const input = z.object({ sourceId: z.string().max(150).optional(), force: z.boolean().default(true) }).parse(args); refresh(store, host, input.sourceId, input.force); return catalog(store, {}); }
  if (action === "translateTitle") {
    const input = z.object({ sourceId: z.string().max(150), id: z.string().max(250) }).parse(args);
    const source = store.state!.sources.find(source => source.id === input.sourceId && source.builtIn && source.enabled);
    const item = source && store.caches.get(source.id)?.items.find(item => item.id === input.id);
    if (!item || item.personalId) throw new Error("Chỉ tự dịch tiêu đề từ các nguồn cộng đồng có sẵn; bản cá nhân và nguồn tùy chỉnh không gửi đi.");
    const path = resolve(store.directory, `title${createHash("sha256").update(JSON.stringify([promptKey(item), item.title])).digest("hex")}.json`);
    const cached = await readJson<{ title?: string }>(path, {}).catch(() => ({} as { title?: string }));
    requestSignal.throwIfAborted();
    if (typeof cached.title === "string" && cached.title.trim() && cached.title.length <= 1000) return cached;
    let task = titleJobs.get(path);
    if (!task) {
      const signal = lifetime.signal;
      task = (async () => {
        const url = new URL("https://translate.googleapis.com/translate_a/single");
        for (const [key, value] of Object.entries({ client: "gtx", sl: "auto", tl: "vi", dt: "t", q: item.title })) url.searchParams.set(key, value);
        const response = JSON.parse(new TextDecoder().decode(await builtinDownload(url.href, signal))) as unknown;
        const parts = Array.isArray(response) && Array.isArray(response[0]) ? response[0] : [];
        const title = parts.map(part => Array.isArray(part) && typeof part[0] === "string" ? part[0] : "").join("").trim();
        if (!title || title.length > 1000) throw new Error("Chưa dịch được tiêu đề; giữ tiêu đề nguồn.");
        await saveJson(path, { title });
        return { title };
      })().finally(() => titleJobs.delete(path));
      titleJobs.set(path, task);
    }
    return task;
  }
  if (action === "favorite") {
    const input = z.object({ revision: z.number().int(), sourceId: z.string().max(150), id: z.string().max(250), favorite: z.boolean() }).parse(args);
    await mutate(store, input.revision, state => { const keys = new Set(state.favorites); input.favorite ? keys.add(promptKey(input)) : keys.delete(promptKey(input)); state.favorites = [...keys]; });
    return { revision: store.state!.revision };
  }
  if (action === "savePersonal") {
    const input = z.object({ revision: z.number().int(), item: itemSchema }).parse(args);
    if ([input.item.coverUrl, input.item.sourceUrl, ...input.item.referenceImageUrls].some(url => url && !safeUrl(url))) throw new Error("Địa chỉ ảnh và bài nguồn phải là URL HTTP hoặc HTTPS hợp lệ.");
    let result: PromptItem | undefined;
    await mutate(store, input.revision, state => {
      const id = input.item.personalId || crypto.randomUUID();
      const existing = input.item.personalId ? state.personal.findIndex(item => item.personalId === id) : -1;
      if (input.item.personalId && existing < 0) throw new Error("Không tìm thấy prompt cá nhân cần sửa.");
      result = { ...input.item, coverUrl: safeUrl(input.item.coverUrl), sourceUrl: safeUrl(input.item.sourceUrl), referenceImageUrls: input.item.referenceImageUrls.map(safeUrl), sourceId: "personal", id, personalId: id, originalKey: input.item.originalKey || promptKey(input.item), createdAt: input.item.createdAt || new Date().toISOString() };
      if (existing < 0) state.personal.unshift(result); else state.personal[existing] = result;
    });
    return result;
  }
  if (action === "saveSource") {
    const input = z.object({ revision: z.number().int(), id: z.string().max(150).optional(), name: z.string().trim().min(1).max(140), url: z.url().max(4096), enabled: z.boolean() }).parse(args);
    const url = new URL(input.url); if (url.protocol !== "https:" || url.username || url.password) throw new Error("Nguồn JSON phải là địa chỉ HTTPS không chứa tài khoản.");
    await mutate(store, input.revision, state => {
      const existing = state.sources.find(source => source.id === input.id);
      if (input.id && !existing) throw new Error("Không tìm thấy nguồn prompt.");
      if (existing) { existing.enabled = input.enabled; if (!existing.builtIn) { existing.name = input.name; existing.url = url.href; } }
      else { if (state.sources.some(source => source.url === url.href)) throw new Error("Nguồn này đã có trong thư viện."); state.sources.push({ id: crypto.randomUUID(), name: input.name, url: url.href, homepage: url.href, enabled: input.enabled, builtIn: false }); }
    });
    return { revision: store.state!.revision };
  }
  if (action === "remove") {
    const input = z.object({ revision: z.number().int(), kind: z.enum(["source", "personal"]), id: z.string().max(250), confirmation: z.string().max(300) }).parse(args);
    if (input.confirmation !== `XÓA ${input.id}`) throw new Error("Chưa xác nhận xóa mục này.");
    await mutate(store, input.revision, state => {
      if (input.kind === "source") { const source = state.sources.find(item => item.id === input.id); if (!source || source.builtIn) throw new Error("Chỉ xóa được nguồn tùy chỉnh."); state.sources = state.sources.filter(item => item.id !== input.id); }
      else state.personal = state.personal.filter(item => item.personalId !== input.id);
    });
    return { revision: store.state!.revision };
  }
  if (action === "references") {
    if (!host.directory) throw new Error("Hãy chọn dự án trước khi lấy ảnh tham chiếu.");
    const input = z.object({ urls: z.array(z.url().max(4096)).max(16) }).parse(args);
    const references: { path: string; mimeType: string; label: string }[] = [];
    const signal = lifetime.signal;
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(4, input.urls.length) }, async () => { while (cursor < input.urls.length && !signal.aborted) {
      const index = cursor++; const url = input.urls[index]!;
      const bytes = await host.downloadFile(url, { accept: "image/*", signal });
      const buffer = Buffer.from(bytes); let mimeType = "";
      if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mimeType = "image/png";
      else if (buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) mimeType = "image/jpeg";
      else if (buffer.subarray(0, 4).toString() === "RIFF" && buffer.subarray(8, 12).toString() === "WEBP") mimeType = "image/webp";
      else if (["GIF87a", "GIF89a"].includes(buffer.subarray(0, 6).toString())) mimeType = "image/gif";
      if (!mimeType) throw new Error(`Ảnh tham chiếu ${index + 1} không phải PNG, JPG, WEBP hoặc GIF hợp lệ.`);
      references[index] = { ...await host.writeReference(buffer, mimeType), label: `Ảnh tham chiếu ${index + 1}` };
    } }));
    signal.throwIfAborted();
    return references;
  }
  throw new Error("Plugin thư viện prompt không hỗ trợ thao tác này.");
}
