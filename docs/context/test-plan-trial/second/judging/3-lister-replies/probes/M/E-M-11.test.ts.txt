// Probe E-M-11 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-11.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-11.test.ts
// Passes on the unedited source; must fail with edit E-M-11 applied.
import { expect, test } from "vitest";
import { withProtocol } from "../src";

test("E-M-11", () => {
  expect(withProtocol("custom:/x", "https://")).toBe("https:///x");
});
