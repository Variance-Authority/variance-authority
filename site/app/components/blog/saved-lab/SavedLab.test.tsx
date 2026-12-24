// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Kind } from "./drafts";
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
    corner: () => container.querySelector("output")!.textContent,
    says: () => container.querySelector('[role="status"]')!.textContent,
    inside: (selector: string) =>
      [...container.querySelectorAll(`.saved-lab-inside ${selector}`)].map((node) => node.textContent),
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

it("starts over with the repaired form, which keeps both words", async () => {
  const page = await open("code");
  await page.press("Type it for me");
  await page.wait(4000);
  await page.press("repaired");
  expect(page.says()).toBe("Let the page type for you, or type something yourself.");
  await page.press("Type it for me");
  await page.wait(6000);
  expect(page.says()).toBe("The server has everything you typed.");
  await page.leave();
});

it.each([
  ["code", "li[data-lit]", ["  await server.put(draft.text)waits here"]],
  ["graph", "[data-active]", ["saving"]],
  ["phases", "thead [data-active]", ["saving"]],
] as const)("lights the part of the %s that waits for the server", async (kind, selector, lit) => {
  const page = await open(kind);
  await page.press("Type it for me");
  await page.wait(900);
  expect(page.inside(selector)).toEqual(lit);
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
