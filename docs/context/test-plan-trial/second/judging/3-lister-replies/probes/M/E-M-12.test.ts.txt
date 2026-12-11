// Probe E-M-12 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-12.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-12.test.ts
// Passes on the unedited source; must fail with edit E-M-12 applied.
import { expect, test } from "vitest";
import { withProtocol } from "../src";

test("E-M-12", () => {
  expect(withProtocol(String.raw`https:\\foo.com`, "http://")).toBe("http://foo.com");
});
