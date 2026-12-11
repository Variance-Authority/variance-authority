// Probe K-M (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-K-M.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-K-M.test.ts
// Passes on the unedited source; must fail with edit K-M applied.
import { expect, test } from "vitest";
import { withoutHost } from "../src";

test("K-M", () => {
  expect(withoutHost("https://example.com")).toBe("/");
});
