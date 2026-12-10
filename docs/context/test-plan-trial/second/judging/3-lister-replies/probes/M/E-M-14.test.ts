// Probe E-M-14 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-14.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-14.test.ts
// Passes on the unedited source; must fail with edit E-M-14 applied.
import { expect, test } from "vitest";
import { isEqual } from "../src";

test("E-M-14", () => {
  expect(isEqual("/foo", "/foo", { leadingSlash: true })).toBe(true);
});
