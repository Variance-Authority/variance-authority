import { expect, it } from "vitest";
import post from "../../../../../../docs/blog/the-corner-says-saved.md?raw";
import codeBroken from "./broken.code.js?raw";
import graphBroken from "./broken.graph.js?raw";
import phasesBroken from "./broken.phases.js?raw";
import codeFixed from "./fixed.code.js?raw";
import { GRAPH, PAGE, PHASES_CODE, type Line } from "./index";

/** The code alone: no marks, no `export`, and every run of white space as one space. */
const plain = (code: string) =>
  code.replace(/ *\/\/:.*$/gm, "").replace(/^export /gm, "").replace(/\s+/g, " ").trim();

const fences = (language: string) =>
  [...post.matchAll(new RegExp(`^\`\`\`${language}\n(.*?)^\`\`\``, "gms"))].map(([, code]) => code!);

const trimmed = (lines: readonly string[]) => lines.map((line) => line.trim()).sort();

/** The lines that a diff of the post takes away or puts in. */
const changed = (diff: string, sign: "+" | "-") =>
  diff.split("\n").filter((line) => line.startsWith(sign)).map((line) => line.slice(1));

const [CODE_DIFF, GRAPH_DIFF, PHASES_DIFF] = fences("diff");

it.each([
  ["code", codeBroken],
  ["graph", graphBroken],
  ["phases", phasesBroken],
])("runs the broken %s that the post lists, and nothing else", (_, listing) => {
  const rest = fences("js").reduce((text, fence) => plain(text.replace(plain(fence), "")), plain(listing));
  expect(rest).toBe("");
});

it.each([
  ["graph", GRAPH, GRAPH_DIFF!],
  ["phases", PHASES_CODE, PHASES_DIFF!],
])("marks in the %s the lines that the post's diff changes", (_, { broken, fixed }, diff) => {
  const marked = (lines: readonly Line[]) => trimmed(lines.filter(({ change }) => change).map(({ code }) => code));
  expect(marked(broken)).toEqual(trimmed(changed(diff, "-")));
  expect(marked(fixed)).toEqual(trimmed(changed(diff, "+")));
});

it("runs the fixed code that the post ends up with", () => {
  const fixed = plain(codeFixed);
  for (const line of changed(CODE_DIFF!, "+")) expect(fixed).toContain(plain(line));
  expect(post).toContain("With `let saving = false` above the draft, `save` becomes:");
  expect(fixed).toContain("let saving = false const draft");
  expect(fixed).toContain(plain(fences("js").findLast((fence) => fence.startsWith("async save"))!));
});

it("shows the page's code as the post lists it", () => {
  expect(plain(post)).toContain(plain(PAGE.map((line) => line.code).join("\n")));
});
