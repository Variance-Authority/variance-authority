// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Kind } from "./drafts";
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
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(() => root.render(<SavedLab kind={kind} latency={900} />));
  return {
    press: (label: string) =>
      act(() => [...container.querySelectorAll("button")].find((button) => button.textContent === label)!.click()),
    wait: (time: number) => act(() => vi.advanceTimersByTimeAsync(time)),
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
