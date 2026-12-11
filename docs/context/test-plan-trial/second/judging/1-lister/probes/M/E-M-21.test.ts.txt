// Probe E-M-21 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-21.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-21.test.ts
// Passes on the unedited source; must fail with edit E-M-21 applied.
import { expect, test } from "vitest";
import { withoutFragment } from "../src";

test("E-M-21", () => {
  expect(withoutFragment("foo/bar#x")).toBe("foo/bar");
});
