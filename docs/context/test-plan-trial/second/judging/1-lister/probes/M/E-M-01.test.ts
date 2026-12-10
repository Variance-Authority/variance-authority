// Probe E-M-01 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-01.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-01.test.ts
// Passes on the unedited source; must fail with edit E-M-01 applied.
import { expect, test } from "vitest";
import { hasProtocol } from "../src";

test("E-M-01", () => {
  expect(hasProtocol("//test.com", { strict: true, acceptRelative: true })).toBe(false);
});
