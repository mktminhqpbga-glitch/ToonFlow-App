import { describe, expect, test } from "bun:test";
import { parseHuobaoBundleState } from "./huobaoBundle";

const valid = { bundle: "bundle-Ab1234", version: "4.0.12", revision: "a".repeat(40) };

describe("Huobao active bundle", () => {
  test("reads the actual upstream version and source revision", () => {
    expect(parseHuobaoBundleState(JSON.stringify(valid))).toEqual(valid);
  });
  test("rejects invalid versions, revisions and paths", () => {
    for (const value of [null, {}, { ...valid, bundle: "../data" }, { ...valid, bundle: "/tmp/bundle" },
      { ...valid, version: "unknown" }, { ...valid, revision: "HEAD" }]) {
      expect(() => parseHuobaoBundleState(JSON.stringify(value))).toThrow();
    }
  });
});
