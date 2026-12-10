// Probe E-M-23 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-23.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-23.test.ts
// Passes on the unedited source; must fail with edit E-M-23 applied.
import { expect, test } from "vitest";
import { isEqual } from "../src";

test("E-M-23", () => {
  expect(isEqual("/foo", "/bar")).toBe(false);
});
