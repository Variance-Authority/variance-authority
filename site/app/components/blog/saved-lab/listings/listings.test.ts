import { expect, it } from "vitest";
import post from "../../../../../../docs/blog/the-corner-says-saved.md?raw";
import codeBroken from "./broken.code.js?raw";
import graphBroken from "./broken.graph.js?raw";
import phasesBroken from "./broken.phases.js?raw";
import codeFixed from "./fixed.code.js?raw";
import graphFixed from "./fixed.graph.js?raw";
import phasesFixed from "./fixed.phases.js?raw";
import { PAGE } from "./index";

/** The code alone: no marks, no `export`, and every run of white space as one space. */
const plain = (code: string) =>
  code.replace(/ *\/\/:.*$/gm, "").replace(/^export /gm, "").replace(/\s+/g, " ").trim();

const fences = (language: string) =>
  [...post.matchAll(new RegExp(`^\`\`\`${language}\n(.*?)^\`\`\``, "gms"))].map(([, code]) => code!);

/** The code before a hunk of a diff and after it. */
const side = (hunk: string, dropped: "+" | "-") =>
  plain(hunk.split("\n").filter((line) => !line.startsWith(dropped)).map((line) => line.slice(1)).join("\n"));

/** The code with every hunk of the post that belongs to it applied. */
function repaired(code: string) {
  return fences("diff").flatMap((diff) => diff.split(/^\s*$/m)).reduce((text, hunk) => {
    const before = side(hunk, "+");
    return before && text.includes(before) ? text.replace(before, () => side(hunk, "-")) : text;
  }, plain(code));
}

it.each([
  ["code", codeBroken],
  ["graph", graphBroken],
  ["phases", phasesBroken],
])("runs the broken %s that the post lists, and nothing else", (_, listing) => {
  const rest = fences("js").reduce((text, fence) => plain(text.replace(plain(fence), "")), plain(listing));
  expect(rest).toBe("");
});

it.each([
  ["graph", graphBroken, graphFixed],
  ["phases", phasesBroken, phasesFixed],
])("runs the fixed %s that the post's diff makes of the broken one", (_, broken, fixed) => {
  expect(repaired(broken)).not.toBe(plain(broken));
  expect(plain(fixed)).toBe(repaired(broken));
});

it("runs the fixed code that the post's diff and its last save make of the broken one", () => {
  const first = repaired(codeBroken);
  expect(first).toContain("if (draft.text === sent) draft.saved = true");
  expect(post).toContain("With `let saving = false` above the draft, `save` becomes:");
  const save = plain(fences("js").find((fence) => fence.startsWith("async save"))!);
  expect(plain(codeFixed)).toBe(
    first
      .replace("const draft", () => "let saving = false const draft")
      .replace(/async save\(\) \{.*?\}(?=,)/, () => save),
  );
});

it("shows the page's code as the post lists it", () => {
  expect(plain(post)).toContain(plain(PAGE.map((line) => line.code).join("\n")));
});
