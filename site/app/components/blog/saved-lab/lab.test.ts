import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import post from "../../../../../docs/blog/the-corner-says-saved.md?raw";
import { createDraft, type Kind } from "./drafts";
import { BLANK, createLab, type Frame } from "./lab";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

async function play(kind: Kind, repaired: boolean, latency: number) {
  const frames: Frame[] = [BLANK];
  const lab = createLab({ kind, repaired, latency: () => latency, show: (frame) => frames.push(frame) });
  lab.play();
  await vi.runAllTimersAsync();
  const last = frames[frames.length - 1];
  lab.stop();
  return { frames, last, ran: new Set(frames.flatMap((frame) => frame.ran)) };
}

describe.each<Kind>(["code", "graph", "phases"])("the form written as %s", (kind) => {
  it.each([0, 40])("as first written, saves everything when an answer takes %i ms", async (latency) => {
    const { frames, last } = await play(kind, false, latency);
    expect(last).toMatchObject({ server: "Dear Anna", phase: "saved", busy: false });
    expect(frames.some((frame) => frame.wrong)).toBe(false);
  });

  it("as first written, loses the second word when an answer takes 900 ms", async () => {
    const { last } = await play(kind, false, 900);
    expect(last).toMatchObject({ text: "Dear Anna", server: "Dear", phase: "saved", wrong: true, busy: false });
  });

  it.each([0, 40, 900, 5000])("repaired, is never wrong when an answer takes %i ms", async (latency) => {
    const { frames, last } = await play(kind, true, latency);
    expect(last).toMatchObject({ server: "Dear Anna", phase: "saved", busy: false });
    expect(frames.some((frame) => frame.wrong)).toBe(false);
  });
});

/** The code of the page as the post lists it, around one of the forms and with a script instead of a reader. */
async function playListedPage(kind: Kind, repaired: boolean, latency: number, script: Frame) {
  const page = /^let timer\n[^]*?(?=^```)/m.exec(post)![0];
  const left: number[] = [];
  const from = performance.now();
  const form = createDraft(kind, {
    repaired,
    ran: () => {},
    changed: () => {},
    server: {
      put() {
        left.push(performance.now() - from);
        // The latency is what these cases vary, and the clock is fake: nothing here waits for something to settle.
        return new Promise((resolve) => void setTimeout(resolve, latency));
      },
    },
  });
  const draft = {
    type: form.type,
    save: form.save,
    get saved() { return form.read().phase === "saved"; },
  };
  const input = { value: "", addEventListener: (_: string, typed: () => void) => { input.typed = typed; }, typed: () => {} };
  new Function("draft", "input", page)(draft, input);
  for (const [index, at] of script.letters.entries()) {
    await vi.advanceTimersByTimeAsync(from + at - performance.now());
    input.value = script.text.slice(0, index + 1);
    input.typed();
  }
  await vi.runAllTimersAsync();
  form.stop();
  return left;
}

describe.each<Kind>(["code", "graph", "phases"])("the page around the form written as %s", (kind) => {
  it.each([
    [false, 40], [false, 900], [false, 5000], [true, 40], [true, 900], [true, 2000], [true, 5000],
  ])("saves when the page of the post does (repaired: %s, an answer takes %i ms)", async (repaired, latency) => {
    const { last } = await play(kind, repaired, latency);
    const left = last.requests.map((request) => request.left);
    expect(left).toEqual(await playListedPage(kind, repaired, latency, last));
  });
});

describe("what runs inside", () => {
  it("is the edges XState reports", async () => {
    expect((await play("graph", true, 900)).ran).toEqual(
      new Set([
        "saved:TYPE:unsaved", "unsaved:TYPE:unsaved", "unsaved:SAVE:saving",
        "saving:TYPE:saving", "saving:done:unsaved", "saving:done:saved",
        "saved:TYPE", "unsaved:TYPE", "unsaved:SAVE", "saving:TYPE", "saving:done",
      ]),
    );
  });

  it("is the faste handlers that were called", async () => {
    expect((await play("phases", true, 900)).ran).toEqual(new Set([
        "write:saved", "write:unsaved", "write:saving", "type:saved", "save:unsaved", "arrived:saving",
        "write", "type", "save", "arrived",
      ]));
  });
});

it("drops a save that is still on its way when the tab closes", async () => {
  let frame = BLANK;
  const lab = createLab({ kind: "code", repaired: true, latency: () => 900, show: (next) => { frame = next; } });
  lab.type("Dear");
  await vi.advanceTimersByTimeAsync(700);
  lab.close();
  await vi.runAllTimersAsync();
  expect(frame).toMatchObject({ closed: true, phase: "unsaved", server: "" });
  expect(frame.requests).toEqual([{ sent: "Dear", left: expect.any(Number) }]);
});

it("stops typing for the reader once the reader types", async () => {
  let frame = BLANK;
  const lab = createLab({ kind: "code", repaired: true, latency: () => 40, show: (next) => { frame = next; } });
  lab.play();
  await vi.advanceTimersByTimeAsync(200);
  lab.type("Hello");
  await vi.runAllTimersAsync();
  expect(frame).toMatchObject({ text: "Hello", server: "Hello", phase: "saved" });
  lab.stop();
});

it("stands still while nothing is going on", async () => {
  const show = vi.fn();
  const lab = createLab({ kind: "code", repaired: true, latency: () => 900, show });
  lab.type("Dear");
  await vi.runAllTimersAsync();
  const { now } = show.mock.lastCall![0];
  await vi.advanceTimersByTimeAsync(5000);
  lab.tick();
  expect(show.mock.lastCall![0]).toMatchObject({ now, busy: false, server: "Dear" });
  lab.stop();
});

it.each([
  ["graph", "saving:error:unsaved"],
  ["phases", "failed:saving"],
] as const)("goes back to unsaved when a save fails in the form written as %s", async (kind, ran) => {
  const heard: string[] = [];
  const draft = createDraft(kind, {
    repaired: true,
    ran: (...ids) => heard.push(...ids),
    changed: () => {},
    server: { put: () => Promise.reject(new Error("no network")) },
  });
  draft.type("Dear");
  draft.save();
  await vi.advanceTimersByTimeAsync(0);
  expect(draft.read().phase).toBe("unsaved");
  expect(heard.at(-1)).toBe(ran);
  draft.stop();
});
