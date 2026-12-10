// Probe E-M-24 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-24.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-24.test.ts
// Passes on the unedited source; must fail with edit E-M-24 applied.
import { expect, test } from "vitest";
import { withFragment } from "../src";

test("E-M-24", () => {
  expect(withFragment("https://example.com#bar", undefined as any)).toBe("https://example.com#bar");
});
