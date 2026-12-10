// Probe E-M-27 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-27.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-27.test.ts
// Passes on the unedited source; must fail with edit E-M-27 applied.
import { expect, test } from "vitest";
import { withoutProtocol } from "../src";

test("E-M-27", () => {
  expect(withoutProtocol("example.com")).toBe("example.com");
});
