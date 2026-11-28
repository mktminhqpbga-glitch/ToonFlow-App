import { createHash } from "node:crypto";
import { beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, realpath, writeAtomic } from "@toonflow/file";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { ProviderTaskData } from "@toonflow/providers";

const root = await mkdtemp(join(tmpdir(), "macflowGeminiPreflight"));
process.env.TOONFLOW_DATA_DIR = root;
const { createApp } = await import("../src/app");
const { default: conf } = await import("../src/utils/conf");
const { isLegacyGeminiPreflightFailure, loadMediaProviderSource } = await import("../src/utils/media/provider");
const localTasks = await import("../src/utils/media/tasks");
const source = (await readFile(resolve(import.meta.dirname, "../../../packages/providers/src/media/geminiWebToApi.ts"))).toString();
const project = join(root, "workspaces", "qa");
const config = { baseUrl: "http://127.0.0.1:4981/openai/v1", apiKey: "not-needed" };
const request = { model: "gemini-auto", prompt: "Ảnh con mèo", ratio: "1:1", size: "1024x1024" };
const modelError = "Không kiểm tra được các mô hình của Gemini Web To API. Chưa gửi yêu cầu tạo.";

beforeAll(async () => {
  await mkdir(project, { recursive: true });
  await createApp({ dataDirectory: root, webRoot: root, providersRoot: resolve(import.meta.dirname, "../../../packages/providers/src") });
}, 30000);

describe("Gemini Web To API: phân biệt kiểm tra mô hình và yêu cầu tạo ảnh", () => {
  test("GET /models lỗi không gửi POST và được host xác nhận chưa tạo ảnh", async () => {
    const calls: string[] = [];
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(init?.method ?? "GET");
      throw new Error("Không kết nối được cổng 4981");
    }) as typeof fetch;
    const provider = await loadMediaProviderSource(source, config, undefined, mockFetch);
    let reason: unknown;
    try { await provider.generateImage!(request); }
    catch (error) { reason = error; }
    expect((reason as Error)?.message).toBe(modelError);
    expect(isLegacyGeminiPreflightFailure(reason)).toBe(true);
    expect(calls).toEqual(["GET"]);
  });

  test("mất kết nối sau POST vẫn là tác vụ chưa rõ kết quả, không được coi là chưa gửi", async () => {
    const calls: string[] = [];
    const saved: ProviderTaskData[] = [];
    const mockFetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push(method);
      if (method === "POST") throw new Error("Không rõ máy chủ đã nhận yêu cầu hay chưa");
      return Response.json({ data: [{ id: "gemini-auto" }] });
    }) as typeof fetch;
    const provider = await loadMediaProviderSource(source, config, undefined, mockFetch, undefined, async data => { saved.push(data); });
    let reason: unknown;
    try { await provider.generateImage!(request); }
    catch (error) { reason = error; }
    expect(isLegacyGeminiPreflightFailure(reason)).toBe(false);
    expect(calls).toEqual(["GET", "POST"]);
    expect(saved).toHaveLength(1);
  });

  test("lỗi GET /models đã lưu từ bản cũ được kết thúc mà không đụng tác vụ khác", async () => {
    const writeFixture = async (providerId: string) => {
      const taskId = crypto.randomUUID();
      const cwd = await realpath(project);
      const key = process.platform === "win32" ? cwd.toLowerCase() : cwd;
      const directory = join(dirname(conf.path), "mediaTasks", `workspace${createHash("sha256").update(key).digest("hex")}`);
      const file = join(directory, `task${taskId.replaceAll("-", "")}.json`);
      const now = Date.now();
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await writeAtomic(file, JSON.stringify({
        version: 1, taskId, cwd, mediaType: "image",
        request: { providerId, modelId: "gemini-auto", prompt: "Ảnh con mèo" },
        state: "interrupted", createdAt: now, updatedAt: now, checkpoint: {},
        result: { code: 500, data: null, message: modelError },
      }), { mode: 0o600 });
      return { taskId, file };
    };
    const legacy = await writeFixture("geminiWebToApi");
    const unrelated = await writeFixture("mac2ApiGemini");
    expect((await localTasks.status(project, [legacy.taskId]))[0]?.state).toBe("failed");
    expect(JSON.parse((await readFile(legacy.file)).toString()).state).toBe("failed");
    expect((await localTasks.status(project, [unrelated.taskId]))[0]?.state).toBe("interrupted");
  });
});
