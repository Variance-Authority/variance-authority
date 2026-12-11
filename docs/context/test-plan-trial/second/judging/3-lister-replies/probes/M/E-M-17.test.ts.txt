// Probe E-M-17 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-17.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-17.test.ts
// Passes on the unedited source; must fail with edit E-M-17 applied.
import { expect, test } from "vitest";
import { withFragment } from "../src";

test("E-M-17", () => {
  expect(withFragment("https://example.com#bar", "#")).toBe("https://example.com#bar");
});
