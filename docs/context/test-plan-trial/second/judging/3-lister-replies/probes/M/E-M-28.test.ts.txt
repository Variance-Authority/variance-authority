// Probe E-M-28 (project M, ufo). PREPARED ONLY (step 2): used only if the referee rules open-M O5 / S-M1 a gap.
// Copy to the work copy of ../ufo at: test/probe-E-M-28.test.ts
// Run from the work copy root:
//   node_modules/.bin/vitest run --maxWorkers=4 test/probe-E-M-28.test.ts
// Passes on the unedited source; must fail with edit E-M-28 applied (protocol dropped).
import { expect, test } from "vitest";
import { stringifyParsedURL } from "../src";

test("E-M-28", () => {
  expect(
    stringifyParsedURL({ protocol: "https:", host: "x.com", pathname: "/a", search: "", hash: "" }),
  ).toBe("https://x.com/a");
});
