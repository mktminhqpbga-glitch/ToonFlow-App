import { expect, test } from "bun:test";
import { AgentSelectionError, classifyAgentError } from "../services/huobaoDrama/agentDiagnostics";
import { vietnameseError } from "../services/huobaoDrama/vietnameseErrors";

test("structured upstream status survives wrapping without leaking keys", () => {
  for (const [status, code] of [[429,"AI_RATE_LIMIT"],[503,"AI_UNAVAILABLE"],[401,"AI_AUTH"],[404,"AI_MODEL_MISSING"],[400,"AI_INVALID_REQUEST"],[504,"AI_TIMEOUT"]] as const) {
    const error = Object.assign(new Error("private token fixture"), {statusCode:status});
    const issue=classifyAgentError(new Error("wrapped",{cause:error}));
    expect(issue.code).toBe(code);
    expect(JSON.stringify(issue)).not.toContain("private token");
    expect(vietnameseError(issue.code)).toBeTruthy();
  }
});
test("missing configuration and uncertain delivery are distinct",()=>{
  expect(classifyAgentError(new AgentSelectionError("AI_CONFIG_MISSING"))).toEqual({status:400,code:"AI_CONFIG_MISSING"});
  expect(classifyAgentError(new Error("RESOURCE_EXHAUSTED"))).toEqual({status:429,code:"AI_RATE_LIMIT"});
  expect(classifyAgentError(new Error("unclassified private body"))).toEqual({status:502,code:"AI_AGENT_FAILED"});
  expect(vietnameseError("AI_SCRIPT_NOT_SAVED")).toBeTruthy();
});
