// Probe E-M-05 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-05.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-05.test.ts
// Passes on the unedited source; must fail with edit E-M-05 applied.
import { expect, test } from "vitest";
import { isRelative } from "../src";

test("E-M-05", () => {
  expect(isRelative("foo")).toBe(false);
});
