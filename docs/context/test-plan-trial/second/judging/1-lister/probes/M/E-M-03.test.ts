// Probe E-M-03 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-03.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-03.test.ts
// Passes on the unedited source; must fail with edit E-M-03 applied.
import { expect, test } from "vitest";
import { hasProtocol } from "../src";

test("E-M-03", () => {
  expect(hasProtocol("a://x")).toBe(false);
  expect(hasProtocol("a://x", { strict: true })).toBe(false);
});
