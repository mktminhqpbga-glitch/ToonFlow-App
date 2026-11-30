import { afterAll, describe, expect, test } from "bun:test";
import { mkdtemp, mkdir, readFile, writeAtomic } from "@toonflow/file";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Context } from "@earendil-works/pi-ai";

// Isolated data and local fake gateway. Never submits to an external AI.
const root = await mkdtemp(join(tmpdir(), "macflowTextTest-"));
process.env.TOONFLOW_DATA_DIR = root;
const { saveConnection } = await import("../src/utils/mac2Api/connection");
const { selectMac2ApiTextModels, mac2ApiTextPayload, assertMac2ApiTextContext, beginMac2ApiTextRequest, mac2ApiTextHttpError, getMac2ApiTextRecovery, acknowledgeMac2ApiTextRecovery, hasActiveMac2ApiTextRequests, listMac2ApiTextHistory, readMac2ApiTextHistoryResult, isDuplicateMuseText } = await import("../src/utils/mac2Api/text");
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
let delayResponse = 0;
let truncateResponse = false;
const server = Bun.serve({hostname: "127.0.0.1", port: 0, async fetch(req) {
  const path = new URL(req.url).pathname;
  if (req.headers.get("authorization") !== "Bearer m2c_test_text_fixture_123456") return new Response(null, { status: 401 });
  if (path === "/v1/capabilities") return Response.json({ contractVersion: 1, serverVersion: "fixture", providers: [], models,
    limits: { perClientPending: 2, perKindPending: 2 }, features: { idempotency: true, lookupByRequestKey: true, cancel: true } });
  if (path !== "/v1/chat/completions" || req.method !== "POST") return new Response(null, { status: 404 });
  const body = await req.json() as Record<string, unknown>; requests.push(body);
  if (delayResponse) await Bun.sleep(delayResponse);
  if (failure) return Response.json({ detail: "mock 502" }, { status: 502 });
  const event = (delta: object, finish_reason: string | null) => `data: ${JSON.stringify({id:"fixture",object:"chat.completion.chunk",created:1,model:body.model,choices:[{index:0,delta,finish_reason}]})}\n\n`;
  return new Response(event({role:"assistant",content:"offline OK"}, null)+(truncateResponse ? "" : event({},"stop")+"data: [DONE]\n\n"), {headers:{"content-type":"text/event-stream"}});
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


test("node scope isolates history, blocks a second model and retains final text after acknowledgement", async () => {
  const directory = await mkdtemp(join(tmpdir(), "macflow-text-recovery-"));
  const scope = {workspace: "/workspace/one", nodeId: "node-one", revision: "original-revision"};
  const id = crypto.randomUUID();
  const end = await beginMac2ApiTextRequest(id, "chatgpt/text", directory, scope);
  expect(hasActiveMac2ApiTextRequests()).toBe(true);
  expect((await getMac2ApiTextRecovery(scope, directory))?.state).toBe("pending");
  await expect(acknowledgeMac2ApiTextRecovery(scope, id, directory)).rejects.toThrow("đang xử lý");
  await expect(beginMac2ApiTextRequest(crypto.randomUUID(), "muse/text", directory, scope)).rejects.toThrow("biên nhận cũ");
  expect(await getMac2ApiTextRecovery({...scope,workspace:"/workspace/two"}, directory)).toBeNull();
  expect(await getMac2ApiTextRecovery({...scope,nodeId:"node-two"}, directory)).toBeNull();
  await end("completed", "Recovered result");
  expect(await getMac2ApiTextRecovery(scope,directory)).toMatchObject({requestId:id,revision:scope.revision,state:"completed",text:"Recovered result"});
  expect(hasActiveMac2ApiTextRequests()).toBe(false);
  await expect(acknowledgeMac2ApiTextRecovery(scope, crypto.randomUUID(), directory)).rejects.toThrow("thay đổi");
  await acknowledgeMac2ApiTextRecovery(scope,id,directory);
  expect(await getMac2ApiTextRecovery(scope,directory)).toBeNull();
  expect(JSON.parse(await readFile(join(directory,id+".json"),"utf8"))).toMatchObject({state:"completed",text:"Recovered result"});
  expect(await listMac2ApiTextHistory(scope,directory)).toMatchObject([{requestId:id,state:"completed",model:"chatgpt/text"}]);
  expect(await readMac2ApiTextHistoryResult(scope,id,directory)).toMatchObject({state:"completed",text:"Recovered result"});
  expect(await listMac2ApiTextHistory({...scope,nodeId:"other"},directory)).toEqual([]);
  expect(await readMac2ApiTextHistoryResult({...scope,nodeId:"other"},id,directory)).toBeNull();
  await expect(beginMac2ApiTextRequest(id,"chatgpt/text",directory,scope)).rejects.toThrow("đã tồn tại");
});

test("stale pending receipt after process loss is unknown, never submitted again", async () => {
  const directory = await mkdtemp(join(tmpdir(), "macflow-text-stale-"));
  const scope = {workspace: "/workspace/one", nodeId: "node-one", revision: "original-revision"};
  const id = crypto.randomUUID();
  const end = await beginMac2ApiTextRequest(id,"gemini-web/text",directory,scope);
  await end("unknown");
  const path = join(directory,id+".json");
  const receipt = JSON.parse(await readFile(path,"utf8"));
  await writeAtomic(path,JSON.stringify({...receipt,state:"pending"}));
  expect((await getMac2ApiTextRecovery(scope,directory))?.state).toBe("unknown");
  await expect(beginMac2ApiTextRequest(crypto.randomUUID(),"gemini-web/text",directory,scope)).rejects.toThrow("biên nhận cũ");
  await acknowledgeMac2ApiTextRecovery(scope,id,directory);
  expect(await getMac2ApiTextRecovery(scope,directory)).toBeNull();
});

test("HTTP disconnect after dispatch keeps one upstream request and recovers completed result", async () => {
  failure=false; delayResponse=450;
  const workspace=join(root,"workspaces","text-recovery"); await mkdir(workspace,{recursive:true});
  const { createApp }=await import("../src/app");
  const app=await createApp({dataDirectory:root,webRoot:root});
  const listener=app.listen(0,"127.0.0.1");
  await new Promise<void>(resolve=>listener.once("listening",resolve));
  const addr=listener.address(); if(!addr || typeof addr==="string") throw new Error("listener unavailable");
  const origin=`http://127.0.0.1:${addr.port}`;
  const headers={"Content-Type":"application/json","x-toonflow-workspace":"1",Origin:origin};
  const nodeId="recovery-fixture"; const id=crypto.randomUUID();
  const query=new URLSearchParams({directory:workspace,nodeId});
  const status=()=>fetch(origin+"/api/ai/generate/recovery?"+query,{headers}).then(async r=>({status:r.status,data:(await r.json()).data}));
  const input={providerId:"mac2ApiText",modelId:"chatgpt/text",requestId:id,directory:workspace,recovery:{nodeId,revision:"before"},context};
  const count=requests.length;
  const abort=new AbortController();
  try {
    const response=await fetch(origin+"/api/ai/generate",{method:"POST",headers,body:JSON.stringify(input),signal:abort.signal});
    expect(response.status).toBe(200);
    for(let i=0;i<50 && requests.length===count;i++) await Bun.sleep(10);
    expect(requests.length).toBe(count+1);
    abort.abort(); await response.body?.cancel().catch(()=>{});
    let state=await status();
    for(let i=0;i<80 && state.data?.state!=="completed";i++){await Bun.sleep(25);state=await status();}
    expect(state).toMatchObject({status:200,data:{requestId:id,state:"completed",text:"offline OK",revision:"before"}});
    const duplicate=await fetch(origin+"/api/ai/generate",{method:"POST",headers,body:JSON.stringify({...input,requestId:crypto.randomUUID()})});
    expect(duplicate.status).toBe(409); await duplicate.body?.cancel();
    expect(requests.length).toBe(count+1);
    const unauthorized=await fetch(origin+"/api/ai/generate/recovery?"+query);expect(unauthorized.status).toBe(403);await unauthorized.body?.cancel();
    const ack=await fetch(origin+"/api/ai/generate/recovery/ack",{method:"POST",headers,body:JSON.stringify({directory:workspace,nodeId,requestId:id})});
    expect(ack.status).toBe(200);await ack.body?.cancel();expect((await status()).data).toBeNull();
  } finally {abort.abort();delayResponse=0;listener.closeAllConnections();listener.close();}
},10000);


test("truncated upstream SSE cannot be accepted as a completed result", async () => {
  failure=false; truncateResponse=true;
  try {
    const configured=await getConfiguredModel("mac2ApiText","chatgpt/text");
    const stream=streamAi(configured,context,AbortSignal.timeout(5000));
    for await (const _ of stream) {}
    expect((await stream.result()).stopReason).toBe("error");
  } finally {truncateResponse=false;}
});


test("same endpoint, credential and wire model consolidate without switching accounts", async () => {
  const {default:conf}=await import("../src/utils/conf");
  const connection={baseUrl:`http://127.0.0.1:${server.port}/v1`,apiKey:"m2c_test_text_fixture_123456"};
  const legacy={id:"muse2Api",label:"Legacy Muse",apiUrl:connection.baseUrl,apiKey:connection.apiKey,protocol:"openai-completions",models:[{id:"muse/text",label:"Muse"},{id:"muse-spark",label:"Spark"}]};
  expect(isDuplicateMuseText(legacy,"muse/text",connection)).toBe(true);
  expect(isDuplicateMuseText(legacy,"muse-spark",connection)).toBe(false);
  expect(isDuplicateMuseText({...legacy,apiKey:"different"},"muse/text",connection)).toBe(false);
  expect(isDuplicateMuseText({...legacy,apiUrl:"http://127.0.0.1:9999/v1"},"muse/text",connection)).toBe(false);
  expect(isDuplicateMuseText({...legacy,headers:{Authorization:"different"}},"muse/text",connection)).toBe(false);
  const settings=conf.get("settings",{});
  try {
    conf.set("settings",{...settings,customProviders:[legacy]});
    const catalog=await listAiModels();
    expect(catalog.filter(m=>m.modelId==="muse/text")).toHaveLength(1);
    expect(catalog.find(m=>m.modelId==="muse/text")).toMatchObject({providerId:"mac2ApiText",legacyProviderIds:["muse2Api"],supportsAgent:false});
    expect(catalog.find(m=>m.modelId==="muse-spark")).toMatchObject({providerId:"muse2Api"});
    const config=await getConfiguredModel("muse2Api","muse/text");
    expect(config.publicProviderId).toBe("mac2ApiText");
    expect(config.model.id).toBe("muse/text");
    failure=false;const count=requests.length;
    const stream=streamAi(config,context,AbortSignal.timeout(5000));for await(const _ of stream){}
    expect((await stream.result()).stopReason).toBe("stop");
    expect(requests.length).toBe(count+1);expect(requests.at(-1)?.model).toBe("muse/text");
    conf.set("settings",{...settings,customProviders:[{...legacy,apiKey:"another-key"}]});
    expect((await listAiModels()).filter(m=>m.modelId==="muse/text")).toHaveLength(2);
    expect((await getConfiguredModel("muse2Api","muse/text")).publicProviderId).toBe("muse2Api");
  } finally {conf.set("settings",settings);}
});
