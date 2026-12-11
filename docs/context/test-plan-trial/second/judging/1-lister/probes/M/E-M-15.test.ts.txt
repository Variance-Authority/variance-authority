// Probe E-M-15 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-15.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-15.test.ts
// Passes on the unedited source; must fail with edit E-M-15 applied.
import { expect, test } from "vitest";
import { isEqual } from "../src";

test("E-M-15", () => {
  expect(isEqual("/a?x", "/a/?x")).toBe(false);
});
