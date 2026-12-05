import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeAtomic } from "@toonflow/file";

type MediaStatus = { taskId: string; state: string; receiptMissing?: boolean; statusUnavailable?: boolean; resumable?: boolean; result?: { code: number; data?: unknown; message?: string } };
export type StudioQueueHost = { dataDirectory: string; studioRequestVersion?: number; parseMedia(kind: "image" | "video", input: unknown): unknown; startMedia(kind: "image" | "video", input: unknown, id: string): Promise<unknown>; statusStudioMedia(ids: string[]): Promise<MediaStatus[]>; resumeStudioMedia(id: string): Promise<MediaStatus[]>; cancelStudioMedia(id: string): Promise<unknown> };
type Receipt = { id: string; request: unknown; hash: string; status: MediaStatus };
type Queue = { host: StudioQueueHost; kind: "image" | "video"; limit: number; jobs: Receipt[]; loaded?: Promise<void>; saves: Promise<void>; working?: Promise<void>; timer?: ReturnType<typeof setTimeout>; stopped: boolean };
const queues = new Map<string, Queue>();
let stopping = false;
const validId = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
async function save(queue: Queue) {
  const text = JSON.stringify({ version: 1, limit: queue.limit, jobs: queue.jobs });
  const next = queue.saves.catch(() => {}).then(async () => { await mkdir(queue.host.dataDirectory, { recursive: true, mode: 0o700 }); await writeAtomic(resolve(queue.host.dataDirectory, "mediaQueue.json"), text, { mode: 0o600 }); });
  queue.saves = next; await next;
}
async function load(host: StudioQueueHost, kind: Queue["kind"]) {
  if (stopping) throw new Error("Hàng chờ đang dừng để cập nhật. Hãy thử lại sau.");
  let queue = queues.get(host.dataDirectory);
  if (!queue) { queue = { host, kind, limit: 1, jobs: [], saves: Promise.resolve(), stopped: false }; queues.set(host.dataDirectory, queue); }
  const target = queue;
  target.loaded ??= (async () => {
    try {
      const state = JSON.parse(await readFile(resolve(host.dataDirectory, "mediaQueue.json"), "utf8"));
      if (state.version !== 1 || !Number.isInteger(state.limit) || state.limit < 1 || state.limit > 10 || !Array.isArray(state.jobs) || state.jobs.length > 10000 || state.jobs.some((job: Receipt) => !validId(job.id) || typeof job.hash !== "string" || !job.status || job.status.taskId !== job.id)) throw new Error("Dữ liệu không hợp lệ");
      target.limit = state.limit; target.jobs = state.jobs;
    } catch (cause) { if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw new Error("Không đọc được hàng chờ của xưởng. Dữ liệu gốc được giữ nguyên."); }
  })().catch(cause => { target.loaded = undefined; throw cause; });
  await target.loaded;
  if (stopping || target.stopped) throw new Error("Hàng chờ đang dừng.");
  await target.saves;
  return target;
}
function pump(queue: Queue) {
  if (queue.working) return queue.working;
  if (queue.stopped || stopping) return Promise.resolve();
  clearTimeout(queue.timer);
  // Defer execution until the promise is assigned, including an empty queue.
  queue.working = Promise.resolve().then(async () => {
    let changed = false;
    const active = queue.jobs.filter(job => ["running", "interrupted"].includes(job.status.state));
    for (let offset = 0; offset < active.length; offset += 100) {
      for (let status of await queue.host.statusStudioMedia(active.slice(offset, offset + 100).map(job => job.id))) {
        if (status.state === "interrupted" && status.resumable) { try { status = (await queue.host.resumeStudioMedia(status.taskId))[0] ?? status; } catch { continue; } }
        const job = queue.jobs.find(job => job.id === status.taskId);
        if (job && !status.statusUnavailable && JSON.stringify(job.status) !== JSON.stringify(status)) { job.status = status; changed = true; }
      }
    }
    let running = queue.jobs.filter(job => job.status.state === "running").length;
    for (const job of queue.jobs.filter(job => job.status.state === "queued")) {
      if (running >= queue.limit || queue.stopped) break;
      try {
        // Check the native receipt first, including requests sent by older studio versions.
        let status = (await queue.host.statusStudioMedia([job.id]))[0];
        if (status?.statusUnavailable) continue;
        if (queue.stopped || job.status.state !== "queued") continue;
        if (status?.receiptMissing) { await queue.host.startMedia(queue.kind, job.request, job.id); status = (await queue.host.statusStudioMedia([job.id]))[0]; }
        else if (!status) continue;
        else if (status.state === "interrupted" && status.resumable) status = (await queue.host.resumeStudioMedia(job.id))[0] ?? status;
        if (status) { job.status = status; changed = true; if (status.state === "running") running++; }
      } catch (cause) {
        if ((cause as { status?: number }).status === 503) break;
        const status = (cause as { status?: number }).status;
        const invalid = status !== undefined && [400, 403, 404, 409, 422].includes(status);
        job.status = { taskId: job.id, state: invalid ? "failed" : "interrupted", result: { code: invalid ? status : 503, message: cause instanceof Error ? cause.message : "Chưa xác nhận được tác vụ. Hãy kiểm tra lại." } }; changed = true;
      }
    }
    if (changed) await save(queue);
  }).catch(() => { /* A temporary status failure keeps existing receipts and is retried. */ }).finally(() => {
    queue.working = undefined;
    if (!queue.stopped && queue.jobs.some(job => ["queued", "running"].includes(job.status.state))) { queue.timer = setTimeout(() => pump(queue), 2000); queue.timer.unref?.(); }
  });
  return queue.working;
}
export function isStudioQueueAction(action: string) { return ["validateMedia", "enqueueMedia", "mediaQueueStatus", "mediaQueueLimit", "cancelQueuedMedia"].includes(action); }
export async function studioQueueAction(action: string, args: Record<string, unknown>, host: StudioQueueHost, kind: Queue["kind"]) {
  if (host.studioRequestVersion !== 2 || typeof host.parseMedia !== "function" || typeof host.statusStudioMedia !== "function" || typeof host.resumeStudioMedia !== "function") throw new Error("Hãy cập nhật ứng dụng Toonflow cùng hai plugin xưởng phiên bản 1.2.0 để dùng giao thức hàng chờ mới.");
  const queue = await load(host, kind);
  if (action === "enqueueMedia" || action === "validateMedia") {
    if (!Array.isArray(args.jobs) || args.jobs.length > 100 || !args.jobs.length) throw new Error("Mỗi lần gửi từ 1 đến 100 tác vụ.");
    const next = args.jobs.map((input: { id: string; request: unknown }) => {
      if (!input || !validId(input.id)) throw new Error("Mã tác vụ không hợp lệ.");
      const request = host.parseMedia(kind, input.request); const hash = createHash("sha256").update(JSON.stringify(request)).digest("hex");
      const existing = queue.jobs.find(job => job.id === input.id);
      if (existing && createHash("sha256").update(JSON.stringify(host.parseMedia(kind, existing.request))).digest("hex") !== hash) throw Object.assign(new Error("Không dùng cùng mã tác vụ cho yêu cầu khác."), { status: 409 });
      return { id: input.id, request, hash, status: { taskId: input.id, state: "queued" } } as Receipt;
    });
    if (new Set(next.map(item => item.id)).size !== next.length) throw new Error("Danh sách tác vụ có mã bị lặp.");
    if (action === "validateMedia") return { ids: next.map(job => job.id) };
    if (queue.jobs.length + next.filter(item => !queue.jobs.some(job => job.id === item.id)).length > 10000) throw new Error("Hàng chờ đã đủ 10.000 tác vụ. Hãy chuyển sang dự án mới.");
    for (const item of next) { const existing = queue.jobs.find(job => job.id === item.id); if (!existing) queue.jobs.push(item); else if (args.resume === true && existing.status.state === "interrupted") existing.status = item.status; }
    await save(queue); pump(queue); return { ids: next.map(job => job.id) };
  }
  if (action === "mediaQueueLimit") { if (!Number.isInteger(args.limit) || Number(args.limit) < 1 || Number(args.limit) > 10) throw new Error("Hàng chờ nhận từ 1 đến 10 yêu cầu cùng lúc."); queue.limit = Number(args.limit); await save(queue); pump(queue); return { limit: queue.limit }; }
  if (action === "cancelQueuedMedia") {
    if (!validId(args.id)) throw new Error("Mã tác vụ không hợp lệ.");
    await queue.working;
    const job = queue.jobs.find(job => job.id === args.id);
    if (!job) await host.cancelStudioMedia(args.id);
    else if (["queued", "running", "interrupted"].includes(job.status.state)) { if (job.status.state !== "queued") await host.cancelStudioMedia(job.id); const current = (await host.statusStudioMedia([job.id]))[0]; job.status = current?.state === "succeeded" ? current : { taskId: job.id, state: "cancelled" }; await save(queue); }
    return {};
  }
  if (!Array.isArray(args.ids) || args.ids.length > 100 || args.ids.some(id => !validId(id))) throw new Error("Danh sách mã tác vụ không hợp lệ.");
  const missing = args.ids.filter(id => !queue.jobs.some(job => job.id === id)) as string[];
  const native = missing.length ? await host.statusStudioMedia(missing) : [];
  await pump(queue);
  return args.ids.map(id => {
    const receipt = queue.jobs.find(job => job.id === id)?.status ?? native.find(status => status.taskId === id);
    if (receipt?.receiptMissing) return { taskId: id, state: "notSubmitted", result: { code: 404, message: "Tác vụ này chưa có biên nhận gửi tới AI. Bạn có thể gửi lại yêu cầu đã lưu bằng cùng mã tác vụ." } };
    return receipt ?? { taskId: id, state: "interrupted", statusUnavailable: true };
  });
}
export async function stopStudioQueues() {
  stopping = true;
  for (const queue of queues.values()) { queue.stopped = true; clearTimeout(queue.timer); }
  await Promise.all([...queues.values()].map(async queue => { await queue.loaded?.catch(() => {}); await queue.working; await queue.saves.catch(() => {}); }));
  queues.clear(); stopping = false;
}
