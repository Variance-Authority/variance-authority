// Probe E-M-09 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-09.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-09.test.ts
// Passes on the unedited source; must fail with edit E-M-09 applied.
import { expect, test } from "vitest";
import { stringifyParsedURL } from "../src";

test("E-M-09", () => {
  const parsed: any = { host: "x.com", pathname: "/a", search: "", hash: "" };
  parsed[Symbol.for("ufo:protocolRelative")] = true;
  expect(stringifyParsedURL(parsed)).toBe("//x.com/a");
});
