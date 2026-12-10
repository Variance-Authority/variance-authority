// Probe E-M-26 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-26.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-26.test.ts
// Passes on the unedited source; must fail with edit E-M-26 applied.
import { expect, test } from "vitest";
import { withoutHost } from "../src";

test("E-M-26", () => {
  expect(withoutHost("#hash")).toBe("/#hash");
});
