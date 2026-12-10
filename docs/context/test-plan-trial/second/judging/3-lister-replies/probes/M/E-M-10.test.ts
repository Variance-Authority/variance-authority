// Probe E-M-10 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-10.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-10.test.ts
// Passes on the unedited source; must fail with edit E-M-10 applied.
import { expect, test } from "vitest";
import { stringifyParsedURL } from "../src";

test("E-M-10", () => {
  expect(stringifyParsedURL({ pathname: "/a", search: "x=1", hash: "" })).toBe("/a?x=1");
});
