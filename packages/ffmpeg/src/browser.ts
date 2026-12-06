import { EventSourceParserStream } from "eventsource-parser/stream";
import { chainMethods, queryMethods, runMethods } from "./browserTypes";
import type { BrowserFfmpegCommand, BrowserFfmpegFactory, BrowserFfmpegOptions, BrowserFfmpegRequest, FfmpegCall, FfmpegRemoteEvent } from "./browserTypes";

export type { BrowserFfmpegCommand, BrowserFfmpegFactory, BrowserFfmpegOptions, BrowserFfmpegEvents } from "./browserTypes";
export type { FfprobeData, FilterSpecification, ScreenshotsConfig } from "./types";

const chainNames = new Set<string>(chainMethods);
const runNames = new Set<string>(runMethods);
const queryNames = new Set<string>(queryMethods);
type Listener = (...args: any[]) => void;

function snapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_key, item) => {
    if (["function", "symbol", "bigint"].includes(typeof item) || (typeof item === "number" && !Number.isFinite(item))) {
      throw new Error("Tham số FFmpeg trong trình duyệt phải tuần tự hóa được; hãy truyền đường dẫn tệp trong workspace");
    }
    return item;
  }));
}

function createCall(method: string, args: unknown[]): FfmpegCall {
  // JSON 会把位置参数 undefined 变成 null；保留原生可选参数的含义。
  return snapshot({ method, args, undefinedArgs: args.flatMap((value, index) => value === undefined ? [index] : []) });
}

function remoteError(value: unknown, fallback = "FFmpeg thực thi thất bại") {
  const details = value && typeof value === "object" ? value as { message?: unknown } : undefined;
  const message = typeof details?.message === "string" && details.message.trim() ? details.message : fallback;
  return Object.assign(new Error(message), details, { message });
}

async function request(input: BrowserFfmpegRequest, signal?: AbortSignal) {
  const response = await fetch("/api/ffmpeg/execute", {
    method: "POST", headers: { "Content-Type": "application/json", "x-toonflow-workspace": "1" },
    body: JSON.stringify(input), signal,
  });
  if (!response.ok) {
    const details: unknown = await response.json().catch(() => {
      signal?.throwIfAborted();
      return undefined;
    });
    throw Object.assign(remoteError(details, `Yêu cầu FFmpeg thất bại (HTTP ${response.status})`), { status: response.status });
  }
  return response;
}

/** 只传输 fluent 调用，执行库和媒体文件始终留在宿主。目录在创建工厂时固定。 */
export async function createBrowserFfmpeg(directory: string, signal?: AbortSignal): Promise<BrowserFfmpegFactory> {
  signal?.throwIfAborted();
  const prepared = await request({ directory, requestId: crypto.randomUUID(), options: {}, calls: [], operation: { method: "prepare", args: [] } }, signal);
  const result = await prepared.json() as { code: number; message?: string };
  if (result.code !== 200) throw remoteError(result);

  function createCommand(options: BrowserFfmpegOptions, calls: FfmpegCall[] = []): BrowserFfmpegCommand {
    const listeners = new Map<string, { callback: Listener; once: boolean }[]>();
    let active: AbortController | undefined;
    function emit(event: string, args: unknown[]) {
      const handlers = [...(listeners.get(event) ?? [])];
      if (event === "error" && !handlers.length) {
        queueMicrotask(() => { throw args[0]; });
      }
      for (const item of handlers) {
        if (item.once) listeners.set(event, (listeners.get(event) ?? []).filter(entry => entry !== item));
        item.callback(...args);
      }
    }

    function start(operation: FfmpegCall, callback?: Listener) {
      if (active) throw new Error("Lệnh FFmpeg hiện đang chạy; hãy dùng clone() để xử lý song song");
      const input = snapshot({ directory, requestId: crypto.randomUUID(), options, calls, operation });
      const controller = active = new AbortController();
      const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      const transport = new AbortController();
      let finished = false;
      let ready = false;
      let cancellation: Promise<void> | undefined;
      const cancel = () => {
        if (!ready || finished || cancellation) return;
        // Bun 不总是把 fetch.abort 传递给 Express；显式取消，并等响应头保证任务已注册。
        cancellation = request({ ...input, options: {}, calls: [], operation: { method: "cancel", args: [] } })
          .then(() => {})
          .catch(error => console.error("Không thể gửi yêu cầu hủy FFmpeg", error))
          .finally(() => transport.abort(requestSignal.reason));
      };
      requestSignal.addEventListener("abort", cancel, { once: true });
      void (async () => {
        requestSignal.throwIfAborted();
        const response = await request(input, transport.signal);
        ready = true;
        if (requestSignal.aborted) cancel();
        if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) throw new Error("Phản hồi FFmpeg không phải luồng sự kiện");
        const reader = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new EventSourceParserStream()).getReader();
        try {
          while (true) {
            const { value, done } = await reader.read();
            requestSignal.throwIfAborted();
            if (done) break;
            if (!value.data) continue;
            const { event, args } = JSON.parse(value.data) as FfmpegRemoteEvent;
            if (["error", "end", "result"].includes(event)) {
              finished = true;
              active = undefined;
            }
            if (event === "error") {
              const error = remoteError(args[0]);
              if (callback) callback(error);
              else emit("error", [error, ...args.slice(1)]);
            } else if (event === "result") callback?.(null, args[0]);
            else emit(event, args);
            if (finished) break;
          }
          if (!finished) throw new Error("Kết nối FFmpeg đã ngắt mà chưa nhận được kết quả hoàn tất");
        } finally {
          await reader.cancel().catch(() => {});
          reader.releaseLock();
        }
      })().catch(async error => {
        // 事件流可能先收到心跳或断开；取消握手完成前不让调用方清理仍在使用的文件。
        if (requestSignal.aborted) await cancellation;
        if (active === controller) active = undefined;
        if (finished) queueMicrotask(() => { throw error; });
        else if (callback) callback(error);
        else emit("error", [error]);
      }).finally(() => requestSignal.removeEventListener("abort", cancel));
    }

    const command = new Proxy({} as BrowserFfmpegCommand, {
      get(_target, name: string) {
        if (["on", "once", "addListener"].includes(name)) return (event: string, callback: Listener) => {
          if (typeof callback !== "function") throw new Error("Bộ lắng nghe sự kiện FFmpeg phải là hàm");
          listeners.set(event, [...(listeners.get(event) ?? []), { callback, once: name === "once" }]);
          return command;
        };
        if (["off", "removeListener"].includes(name)) return (event: string, callback: Listener) => {
          const handlers = listeners.get(event) ?? [];
          const index = handlers.findLastIndex(item => item.callback === callback);
          if (index >= 0) handlers.splice(index, 1);
          return command;
        };
        if (name === "removeAllListeners") return (event?: string) => {
          if (event) listeners.delete(event);
          else listeners.clear();
          return command;
        };
        if (name === "kill") return (mode = "SIGKILL") => {
          if (!["SIGKILL", "SIGTERM"].includes(mode)) throw new Error("FFmpeg trong trình duyệt chỉ hỗ trợ hủy tác vụ");
          active?.abort(new DOMException("Đã hủy tác vụ FFmpeg", "AbortError"));
          return command;
        };
        if (["preset", "usingPreset"].includes(name)) return (preset: (command: BrowserFfmpegCommand) => void) => {
          if (typeof preset !== "function") throw new Error("Preset FFmpeg trong trình duyệt phải dùng hàm cục bộ");
          preset(command);
          return command;
        };
        if (name === "clone") return () => createCommand(snapshot(options), [...snapshot(calls), { method: "clone", args: [] }]);
        if (queryNames.has(name)) return (...args: unknown[]) => {
          const callback = args.pop();
          if (typeof callback !== "function") throw new Error("Truy vấn FFmpeg cần hàm callback");
          start(createCall(name, args), callback as Listener);
        };
        if (runNames.has(name) || chainNames.has(name)) return (...args: unknown[]) => {
          const call = createCall(name, args);
          if (runNames.has(name)) start(call);
          else {
            if (active) throw new Error("Không thể thay đổi cấu hình khi FFmpeg đang chạy");
            calls.push(call);
          }
          return name === "run" ? undefined : command;
        };
        // 不伪装 Promise、Node.js Stream 或子进程，未知属性按普通对象返回 undefined。
        return undefined;
      },
    });
    return command;
  }

  const factory = ((input?: string | BrowserFfmpegOptions, options?: BrowserFfmpegOptions) => {
    return createCommand(snapshot(typeof input === "object" ? input : { ...options, source: input }));
  }) as BrowserFfmpegFactory;
  for (const method of queryMethods) {
    Object.assign(factory, { [method]: (...args: unknown[]) => {
      const command = method === "ffprobe" ? factory(args.shift() as string) : factory();
      Reflect.apply(command[method], command, args);
    } });
  }
  return factory;
}
