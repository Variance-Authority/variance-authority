// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import post from "../../../../../docs/blog/the-corner-says-saved.md?raw";
import { graphEdges, handlers, PHASES, type Kind } from "./drafts";
import drafts from "./drafts.ts?raw";
import { SAVED_FIGURES } from "./figures";
import SavedLab from "./SavedLab";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Opens the form in the page and hands back what a reader can press and see. */
async function open(kind: Kind) {
  return show(<SavedLab kind={kind} latency={900} />);
}

async function show(page: ReactNode) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(() => root.render(page));
  return {
    press: (label: string) =>
      act(() => [...container.querySelectorAll("button")].find((button) => button.textContent === label)!.click()),
    wait: (time: number) => act(() => vi.advanceTimersByTimeAsync(time)),
    /** Sets a field the way a reader does, so that React hears about it. */
    fill: (type: string, value: string) =>
      act(() => {
        const field = container.querySelector<HTMLInputElement>(`input[type="${type}"]`)!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    letters: () => container.querySelectorAll(".saved-lab-stage line[y1='10']").length,
    corner: () => container.querySelector("output")!.textContent,
    says: () => container.querySelector('[role="status"]')!.textContent,
    inside: (selector: string) =>
      [...container.querySelectorAll(`.saved-lab-inside ${selector}`)].map((node) => node.textContent),
    /** Which of these, counted from the top of the figure, are lit. */
    lit: (selector: string) =>
      [...container.querySelectorAll(`.saved-lab-inside ${selector}`)].flatMap((node, index) =>
        node.hasAttribute("data-lit") ? [index] : [],
      ),
    async leave() {
      await act(() => root.unmount());
      container.remove();
    },
  };
}

it("shows a reader what closing the tab loses", async () => {
  const page = await open("code");
  await page.press("Type it for me");
  await page.wait(4000);
  expect(page.corner()).toBe("Saved");
  expect(page.says()).toBe("The corner says “Saved”, and the server has “Dear”.");
  await page.press("Close the tab");
  expect(page.says()).toBe(
    "You closed the tab, and the corner said “Saved”. When you come back, the form says “Dear”.",
  );
  await page.leave();
});

it("lets a reader who deleted the letter close the tab before the server hears of it", async () => {
  const page = await open("code");
  await page.fill("text", "Dear");
  await page.wait(2000);
  await page.fill("text", "");
  await page.press("Close the tab");
  expect(page.says()).toBe(
    "You closed the tab, and the corner said “Not saved”. When you come back, the form says “Dear”.",
  );
  await page.leave();
});

it("starts over with the fixed form, which keeps both words", async () => {
  const page = await open("code");
  await page.press("Type it for me");
  await page.wait(4000);
  await page.press("fixed");
  expect(page.says()).toBe("Let the page type for you, or type something yourself.");
  await page.press("Type it for me");
  await page.wait(6000);
  expect(page.says()).toBe("The server has everything you typed.");
  await page.leave();
});

it.each([
  ["code", "li[data-lit]", ["    if (draft.saved) return", "    draft.save()", "    saveSoon()", "  await server.put(draft.text)waits here"]],
  ["graph", "[data-active]", ["saving"]],
  ["phases", "thead [data-active]", ["saving"]],
] as const)("lights the part of the %s that waits for the server", async (kind, selector, lit) => {
  const page = await open(kind);
  await page.press("Type it for me");
  await page.wait(900);
  expect(page.inside(selector)).toEqual(lit);
  await page.leave();
});

it.each([
  ["code", "ol:last-child li", [1, 2, 5, 6, 8, 9, 10, 11, 13]],
  ["graph", "g", [0, 1, 2, 3, 4, 5]],
  ["phases", "td", [0, 1, 2, 3, 7, 11]],
] as const)("lights every part of the %s that a save goes through", async (kind, selector, parts) => {
  const page = await open(kind);
  await page.press("fixed");
  await page.press("Type it for me");
  const lit = new Set<number>();
  for (let time = 0; time < 5000; time += 50) {
    await page.wait(50);
    page.lit(selector).forEach((part) => lit.add(part));
  }
  expect([...lit].sort((a, b) => a - b)).toEqual(parts);
  await page.leave();
});

it("shows the page find nothing to save after the second word is lost", async () => {
  const page = await open("code");
  await page.press("Type it for me");
  await page.wait(1900);
  expect(page.says()).toBe("The corner says “Saved”, and the server has “Dear”.");
  expect(page.lit("ol:first-child li")).toEqual([]);
  await page.wait(100);
  expect(page.inside("ol:first-child li[data-lit]")).toEqual(["    if (draft.saved) return" + "nothing to save"]);
  expect(page.says()).toBe("The corner says “Saved”, and the server has “Dear”.");
  await page.leave();
});

const inOneLine = (code: string) => code.replace(/\s+/g, " ").trim();
/** The same code with or without the calls that report it, and however its blocks, strings and types are written. */
const bare = (code: string) =>
  code.replace(/ran\([^)]*\)/g, "").replace(/\((\w+) as [^)]*\)/g, "$1").replace(/[\s;{},"']/g, "");
/** The post, with the lines of its diffs as they are once the diff is applied. */
const told = inOneLine(post.replace(/^[+-](?= )/gm, " "));

it.each(["broken", "fixed"])("shows the %s code that runs, as the post lists it", async (version) => {
  const page = await open("code");
  await page.press(version);
  expect(inOneLine(post)).toContain(inOneLine(page.inside("ol:first-child code").join("\n")));
  const [type, save] = inOneLine(page.inside("ol:last-child code").join("\n")).split(/ (?=async save)/);
  expect(inOneLine(post)).toContain(type);
  expect(inOneLine(post)).toContain(save);
  expect(bare(drafts)).toContain(bare(type));
  expect(bare(drafts)).toContain(bare(save));
  await page.leave();
});

it.each(["graph", "phases"] as const)("shows the code of the %s as the post lists it, and the fix as the post makes it", async (kind) => {
  const page = await open(kind);
  await page.press("broken");
  expect(inOneLine(post)).toContain(inOneLine(page.inside("code").join("\n")));
  const gone = page.inside('li[data-change="removed"] code');
  await page.press("fixed");
  const added = page.inside('li[data-change="added"] code');
  expect(gone).not.toEqual([]);
  expect(added).not.toEqual([]);
  for (const line of [...gone, ...added]) expect(told).toContain(inOneLine(line!));
  await page.leave();
});

it.each([
  ["code", "broken", ["  await server.put(draft.text)", "  draft.saved = true"]],
  ["code", "fixed", [
    "  if (saving) return", "  saving = true", "  try {", "    const sent = draft.text", "    await server.put(sent)",
    "    if (draft.text === sent)", "      draft.saved = true", "  } finally {", "    saving = false", "  }",
  ]],
  ["graph", "broken", ["    onDone: 'saved',"]],
  ["graph", "fixed", [
    "guards: {", "  sameText: ({ context, event }) =>", "    context.text === event.output,", "},",
    "    onDone: [", "      { guard: 'sameText',", "        target: 'saved' },", "      { target: 'unsaved' },", "    ],",
  ]],
] as const)("marks every line of the %s that only the %s version has", async (kind, version, lines) => {
  const page = await open(kind);
  await page.press(version);
  expect(page.inside("li[data-change] code")).toEqual(lines);
  await page.leave();
});

it.each(["broken", "fixed"])("runs the %s states and guard that it shows", async (version) => {
  const page = await open("graph");
  await page.press(version);
  const runs = bare(drafts).replace(/repaired\?(\[.*?\]):saved/, version === "fixed" ? "$1" : "saved");
  const shown = page.inside("code").join("\n").split(/^(?=saved: )/m);
  expect(shown).toHaveLength(version === "fixed" ? 2 : 1);
  for (const part of shown) expect(runs).toContain(bare(part));
  await page.leave();
});

it.each(["broken", "fixed"])("runs the %s handlers that it shows", async (version) => {
  const page = await open("phases");
  await page.press(version);
  const shown = page.inside("code").join("\n").split(/^(?=\.on)/m);
  const listed = shown.map((handler) => {
    const [, message, phase, runs] = /^\.on\('(\w+)', (?:\['(\w+)'\], )?(.*)\)$/s.exec(handler.trim())!;
    expect(bare(drafts)).toContain(bare(runs!));
    return { message, phases: phase ? [phase] : PHASES };
  });
  expect(listed).toEqual(handlers(version === "fixed").map(({ message, phases }) => ({ message, phases })));
  await page.leave();
});

it.each([
  ["graph", "broken", ["    onDone: 'saved',"]],
  ["graph", "fixed", ["guards: {", "  sameText: ({ context, event }) =>", "    context.text === event.output,", "},", "      { target: 'unsaved' },"]],
  ["phases", "broken", [".on('arrived', ['saving'], (form) =>", "  form.transitTo('saved'))"]],
  ["phases", "fixed", [".on('arrived', ['saving'], (form, sent) =>", "  form.transitTo(", "    form.state.text === sent", "      ? 'saved' : 'unsaved'))"]],
] as const)("lights the line of the %s, %s, that answers when the first text arrives", async (kind, version, lines) => {
  const page = await open(kind);
  await page.press(version);
  await page.press("Type it for me");
  await page.wait(1800);
  expect(page.inside("li[data-lit] code")).toEqual(lines);
  expect(page.inside("li[data-wrong] code")).toEqual(version === "broken" ? lines : []);
  await page.leave();
});

it.each([
  ["graph", "    src: 'put',"],
  ["phases", "  server.put(sent).then("],
] as const)("says where the %s waits for the server", async (kind, line) => {
  const page = await open(kind);
  await page.press("Type it for me");
  await page.wait(900);
  expect(page.inside("li:has(span)")).toEqual([line + "waits here"]);
  await page.wait(1000);
  expect(page.inside("li:has(span)")).toEqual([]);
  await page.leave();
});

it.each([
  ["broken", ["TYPE", "TYPE", "SAVE", "TYPE", "done", "failed"]],
  ["fixed", ["TYPE", "TYPE", "SAVE", "TYPE", "done [sameText]", "done, or failed"]],
])("draws every edge of the %s machine", async (version, labels) => {
  const page = await open("graph");
  await page.press(version);
  expect(page.inside("g:has(> path)")).toEqual(labels);
  expect(graphEdges(version === "fixed")).toHaveLength(version === "fixed" ? 7 : 6);
  await page.leave();
});

it("saves what a reader types, as late as the slider says", async () => {
  const page = await open("code");
  await page.fill("range", "2000");
  await page.fill("text", "Hello");
  await page.wait(2400);
  expect(page.corner()).toBe("Not saved");
  await page.wait(200);
  expect(page.corner()).toBe("Saved");
  await page.leave();
});

it("lets the first text arrive last, for a reader who pulls the slider back within four seconds", async () => {
  const page = await open("code");
  await page.fill("range", "5000");
  await page.fill("text", "Dear");
  await page.wait(600);
  await page.wait(3900);
  await page.fill("range", "0");
  await page.fill("text", "Dear Anna");
  await page.wait(600);
  expect(page.says()).toBe("");
  expect(page.corner()).toBe("Saved");
  await page.wait(1000);
  expect(page.says()).toBe("The corner says “Saved”, and the server has “Dear”.");
  await page.leave();
});

it("starts again after the tab is closed, as far away as before", async () => {
  const page = await open("code");
  await page.press("in a test");
  await page.press("Type it for me");
  await page.wait(1000);
  await page.press("Close the tab");
  await page.press("Start again");
  expect(page.says()).toBe("Let the page type for you, or type something yourself.");
  await page.press("Type it for me");
  await page.wait(4000);
  expect(page.says()).toBe("The server has everything you typed.");
  await page.leave();
});

it("draws the last few seconds, and lets the older ones go", async () => {
  const page = await open("code");
  const words = ["D", "De", "Dea", "Dear", "Dear ", "Dear A", "Dear An"];
  for (const text of words) {
    await page.fill("text", text);
    await page.wait(1000);
  }
  expect(page.letters()).toBeGreaterThan(0);
  expect(page.letters()).toBeLessThan(words.length);
  await page.leave();
});

it.each([
  ["saved-code", "The server has everything you typed."],
  ["saved-graph", "The corner says “Saved”, and the server has “Dear”."],
  ["saved-phases", "The corner says “Saved”, and the server has “Dear”."],
])("opens the figure %s where the post needs it", async (name, says) => {
  const page = await show(SAVED_FIGURES[name]);
  await page.press("Type it for me");
  await page.wait(4000);
  expect(page.says()).toBe(says);
  await page.leave();
});
