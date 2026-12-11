// Probe E-M-08 (project M, ufo).
// Copy to the work copy of ../ufo at: test/probe-E-M-08.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-08.test.ts
// Passes on the unedited source; must fail with edit E-M-08 applied.
import { expect, test } from "vitest";
import { stringifyParsedURL } from "../src";

test("E-M-08", () => {
  expect(
    stringifyParsedURL({ protocol: "https:", auth: "user:pass", host: "x.com", pathname: "/a", search: "", hash: "" }),
  ).toBe("https://user:pass@x.com/a");
});
