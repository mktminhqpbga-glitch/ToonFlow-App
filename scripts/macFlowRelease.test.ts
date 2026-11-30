import { describe, expect, test } from "bun:test";
import { isNewerMacFlowRelease, parseMacFlowRelease } from "./macFlowRelease";
describe("MacFlow release version", () => {
  test("valid manifest", () => expect(parseMacFlowRelease('{"version":"2.0.1","notes":"fix"}').version).toBe("2.0.1"));
  test("reject invalid version", () => expect(() => parseMacFlowRelease('{"version":"latest","notes":"fix"}')).toThrow());
  test("only strictly newer versions", () => {
    expect(isNewerMacFlowRelease("2.0.9", "2.0.10")).toBe(true);
    expect(isNewerMacFlowRelease("2.1.0", "2.0.10")).toBe(false);
    expect(isNewerMacFlowRelease("2.0.1", "2.0.1")).toBe(false);
  });
});
