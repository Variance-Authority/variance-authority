// Probe E-M-04 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-04.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-04.test.ts
// Passes on the unedited source; must fail with edit E-M-04 applied.
import { expect, test } from "vitest";
import { isScriptProtocol } from "../src";

test("E-M-04", () => {
  expect(isScriptProtocol("https:")).toBe(false);
  expect(isScriptProtocol("")).toBe(false);
  expect(isScriptProtocol(undefined)).toBe(false);
});
