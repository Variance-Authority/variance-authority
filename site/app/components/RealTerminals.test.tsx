// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import change from "../../../examples/checkout-case/artifacts/change.txt?raw";
import coordination from "../../../examples/checkout-case/artifacts/coordination.txt?raw";
import { navigationContext } from "../navigation";
import RealTerminals from "./RealTerminals";

/** Renders the section into the page, so a tab can take focus, and hands back its parts. */
async function mounted() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(() => root.render(<RealTerminals />));
  const tab = (label: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((button) =>
      button.textContent?.includes(label),
    )!;
  const selected = () => container.querySelector('[role="tab"][aria-selected="true"]')?.textContent;
  const terminal = () => container.querySelector('[role="tabpanel"] pre')?.textContent;
  const press = (key: string) =>
    act(() => {
      (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
  const unmount = async () => {
    await act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  };
  return { tab, selected, terminal, press, unmount };
}

it("shows the terminal of the question whose tab a reader clicks", async () => {
  const section = await mounted();
  try {
    await act(() => section.tab("Change").click());
    expect(section.selected()).toContain("Change");
    expect(section.terminal()).toBe(change);
  } finally {
    await section.unmount();
  }
});

it("moves between tabs with the arrow keys, round the ends, and focus follows", async () => {
  const section = await mounted();
  try {
    section.tab("Orientation").focus();
    await section.press("ArrowLeft");
    expect(section.selected()).toContain("Coordination");
    expect(document.activeElement).toBe(section.tab("Coordination"));
    expect(section.terminal()).toBe(coordination);

    await section.press("ArrowRight");
    expect(section.selected()).toContain("Orientation");
    expect(document.activeElement).toBe(section.tab("Orientation"));
  } finally {
    await section.unmount();
  }
});

it("links every tab to a page the site publishes", async () => {
  const section = await mounted();
  try {
    for (const label of ["Orientation", "Change", "Execution", "Review", "Coordination"]) {
      await act(() => section.tab(label).click());
      const link = document.querySelector<HTMLAnchorElement>('[role="tabpanel"] a[href^="/"]')!;
      const path = link.getAttribute("href")!.split("#")[0]!;
      expect(navigationContext(path), `${label} links to ${path}`).toBeDefined();
    }
  } finally {
    await section.unmount();
  }
});
