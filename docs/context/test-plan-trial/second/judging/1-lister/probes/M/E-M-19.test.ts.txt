// Probe E-M-19 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-19.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-19.test.ts
// Passes on the unedited source; must fail with edit E-M-19 applied.
import { expect, test } from "vitest";
import { withoutFragment } from "../src";

test("E-M-19", () => {
  expect(withoutFragment("//host/a#x")).toBe("//host/a");
});
