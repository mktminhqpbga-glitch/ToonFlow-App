import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp } from "@toonflow/file";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Context } from "@earendil-works/pi-ai";

// Isolated data and local fake gateway. Never submits to an external AI.
process.env.TOONFLOW_DATA_DIR = await mkdtemp(join(tmpdir(), "macflowTextTest-"));
const { saveConnection } = await import("../src/utils/mac2Api/connection");
const { selectMac2ApiTextModels, mac2ApiTextPayload, assertMac2ApiTextContext, beginMac2ApiTextRequest, mac2ApiTextHttpError } = await import("../src/utils/mac2Api/text");
const { listAiModels, getConfiguredModel, streamAi } = await import("../src/utils/ai");
const models = [
  { id: "muse/text", provider: "muse", type: "text" as const, ready: true, modes: ["text"] },
  { id: "chatgpt/text", provider: "chatgpt", type: "text" as const, ready: true, modes: ["text"] },
  { id: "gemini-web/text", provider: "gemini-web", type: "text" as const, ready: true, modes: ["text"] },
  { id: "chatgpt/image", provider: "chatgpt", type: "image" as const, ready: true, modes: ["text"] },
];
const context: Context = { messages: [{ role: "user", content: "offline fixture", timestamp: 1 }] };
const requests: Record<string, unknown>[] = [];
let failure = false;
const server = Bun.serve({hostname: "127.0.0.1", port: 0, async fetch(req) {
  const path = new URL(req.url).pathname;
  if (req.headers.get("authorization") !== "Bearer m2c_test_text_fixture_123456") return new Response(null, { status: 401 });
  if (path === "/v1/capabilities") return Response.json({ contractVersion: 1, serverVersion: "fixture", providers: [], models,
    limits: { perClientPending: 2, perKindPending: 2 }, features: { idempotency: true, lookupByRequestKey: true, cancel: true } });
  if (path !== "/v1/chat/completions" || req.method !== "POST") return new Response(null, { status: 404 });
  const body = await req.json() as Record<string, unknown>; requests.push(body);
  if (failure) return Response.json({ detail: "mock 502" }, { status: 502 });
  const event = (delta: object, finish_reason: string | null) => `data: ${JSON.stringify({id:"fixture",object:"chat.completion.chunk",created:1,model:body.model,choices:[{index:0,delta,finish_reason}]})}\n\n`;
  return new Response(event({role:"assistant",content:"offline OK"}, null)+event({},"stop")+"data: [DONE]\n\n", {headers:{"content-type":"text/event-stream"}});
}});
saveConnection(`http://127.0.0.1:${server.port}/v1`, "m2c_test_text_fixture_123456");
afterAll(() => server.stop(true));

describe("mac2API text contract", () => {
  test("only ready canonical text routes with matching provider", () => {
    expect(selectMac2ApiTextModels(models).map(m=>m.id)).toEqual(["muse/text","chatgpt/text","gemini-web/text"]);
    expect(selectMac2ApiTextModels([{...models[0]!, ready:false},{...models[1]!,provider:"muse"},models[3]!])).toEqual([]);
  });
  test("normalizes SDK messages and drops unsupported fields", () => {
    expect(mac2ApiTextPayload({model:"wrong",messages:[{role:"user",content:[{type:"text",text:"a"},{type:"text",text:"b"}]}],stream:true,max_completion_tokens:10,tools:[]},"chatgpt/text")).toEqual({model:"chatgpt/text",messages:[{role:"user",content:"a\nb"}],stream:true});
    expect(()=>mac2ApiTextPayload({messages:[{role:"user",content:[{type:"image_url",image_url:{url:"test"}}]}]},"muse/text")).toThrow();
    expect(()=>assertMac2ApiTextContext({...context,tools:[{name:"read",description:"test",parameters:{type:"object"}}]})).toThrow();
  });
  test("catalog and SDK route correctly for all three models without Agent claim", async () => {
    const catalog = (await listAiModels()).filter(m=>m.providerId === "mac2ApiText");
    expect(catalog.map(m=>m.modelId)).toEqual(["muse/text","chatgpt/text","gemini-web/text"]);
    expect(catalog.every(m=>"supportsAgent" in m && m.supportsAgent===false)).toBe(true);
    for (const model of catalog) {
      const configured = await getConfiguredModel("mac2ApiText",model.modelId);
      const stream = streamAi(configured,context,AbortSignal.timeout(5000));
      for await (const _ of stream) {}
      const result = await stream.result();
      expect(result.stopReason).toBe("stop");
      expect(result.content).toContainEqual({type:"text",text:"offline OK"});
      expect(requests.at(-1)).toEqual({model:model.modelId,messages:[{role:"user",content:"offline fixture"}],stream:true});
    }
  });
  test("upstream failure never retries or switches model", async () => {
    failure=true;const count=requests.length;
    const config=await getConfiguredModel("mac2ApiText","chatgpt/text");
    const stream=streamAi(config,context,AbortSignal.timeout(5000));
    for await(const _ of stream) {}
    expect((await stream.result()).stopReason).toBe("error");
    expect(requests.length).toBe(count+1);
    expect((await stream.result()).errorMessage).toContain("HTTP 502");
    expect(requests.at(-1)?.model).toBe("chatgpt/text");
  });
});


test("receipt prevents concurrent work and replay across completed requests", async () => {
  const directory = await mkdtemp(join(tmpdir(), "macflow-text-receipt-"));
  const id = crypto.randomUUID();
  const end = await beginMac2ApiTextRequest(id, "chatgpt/text", directory);
  await expect(beginMac2ApiTextRequest(crypto.randomUUID(), "chatgpt/text", directory)).rejects.toThrow("đang xử lý");
  await end("unknown");
  await expect(beginMac2ApiTextRequest(id, "chatgpt/text", directory)).rejects.toThrow("đã tồn tại");
  const next = await beginMac2ApiTextRequest(crypto.randomUUID(), "chatgpt/text", directory);
  await next("completed");
  expect(mac2ApiTextHttpError(429)).toContain("hạn mức");
});
