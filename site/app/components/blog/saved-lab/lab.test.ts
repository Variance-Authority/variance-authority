import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FORMS, type Kind } from "./forms";
import { BLANK, createLab, type Frame } from "./lab";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const FIRST = 0;
const REPAIRED = 1;

async function play(kind: Kind, version: 0 | 1, latency: number) {
  const frames: Frame[] = [BLANK];
  const lab = createLab({ open: FORMS[kind][version].open, latency: () => latency, show: (frame) => frames.push(frame) });
  lab.play();
  await vi.runAllTimersAsync();
  const last = frames[frames.length - 1];
  lab.stop();
  return { frames, last, ran: new Set(frames.flatMap((frame) => frame.ran)) };
}

describe.each<Kind>(["code", "graph", "phases"])("the form written as %s", (kind) => {
  it.each([0, 40])("as first written, saves everything when an answer takes %i ms", async (latency) => {
    const { frames, last } = await play(kind, FIRST, latency);
    expect(last).toMatchObject({ server: "Dear Anna", phase: "saved", busy: false });
    expect(frames.some((frame) => frame.wrong)).toBe(false);
  });

  it("as first written, loses the second word when an answer takes 900 ms", async () => {
    const { last } = await play(kind, FIRST, 900);
    expect(last).toMatchObject({ text: "Dear Anna", server: "Dear", phase: "saved", wrong: true, busy: false });
  });

  it.each([0, 40, 900, 5000])("repaired, is never wrong when an answer takes %i ms", async (latency) => {
    const { frames, last } = await play(kind, REPAIRED, latency);
    expect(last).toMatchObject({ server: "Dear Anna", phase: "saved", busy: false });
    expect(frames.some((frame) => frame.wrong)).toBe(false);
  });
});

describe("what runs inside", () => {
  it("is the steps of XState's own edges, and the save", async () => {
    expect((await play("graph", REPAIRED, 900)).ran).toEqual(
      new Set([
        "saved:TYPE:unsaved", "unsaved:TYPE:unsaved", "unsaved:SAVE:saving", "saving:TYPE:saving",
        "saving:xstate.done.actor.put:unsaved", "saving:xstate.done.actor.put:saved", "put", "arrived",
      ]),
    );
  });

  it("is the changes of phase that faste reports, the messages it was sent, and the save", async () => {
    expect((await play("phases", REPAIRED, 900)).ran).toEqual(
      new Set([
        "type", "saved:unsaved", "unsaved:saving", "put", "arrived", "saving:unsaved", "saving:saved",
      ]),
    );
  });

  it("is nothing when XState has no edge for what the page asks", () => {
    const heard: string[] = [];
    const draft = FORMS.graph[REPAIRED].open({
      ran: (...ids) => heard.push(...ids),
      changed: () => {},
      server: { put: () => new Promise(() => {}) },
    });
    draft.type("Dear");
    draft.save();
    const before = [...heard];
    draft.save();
    expect(heard).toEqual(before);
    expect(draft.read().phase).toBe("saving");
    draft.stop();
  });
});

it("drops a save that is still on its way when the tab closes", async () => {
  let frame = BLANK;
  const lab = createLab({ open: FORMS.code[REPAIRED].open, latency: () => 900, show: (next) => { frame = next; } });
  lab.type("Dear");
  await vi.advanceTimersByTimeAsync(700);
  lab.close();
  await vi.runAllTimersAsync();
  expect(frame).toMatchObject({ closed: true, phase: "unsaved", server: "" });
  expect(frame.requests).toEqual([{ sent: "Dear", arrived: false }]);
});

it("stops typing for the reader once the reader types", async () => {
  let frame = BLANK;
  const lab = createLab({ open: FORMS.code[REPAIRED].open, latency: () => 40, show: (next) => { frame = next; } });
  lab.play();
  await vi.advanceTimersByTimeAsync(200);
  lab.type("Hello");
  await vi.runAllTimersAsync();
  expect(frame).toMatchObject({ text: "Hello", server: "Hello", phase: "saved" });
  lab.stop();
});

it.each([
  ["graph", "as first written", FIRST, "saving:xstate.error.actor.put:unsaved"],
  ["graph", "repaired", REPAIRED, "saving:xstate.error.actor.put:unsaved"],
  ["phases", "as first written", FIRST, "saving:unsaved"],
  ["phases", "repaired", REPAIRED, "saving:unsaved"],
] as const)("goes back to unsaved when a save fails in the form written as %s, %s", async (kind, _, version, ran) => {
  const heard: string[] = [];
  const draft = FORMS[kind][version].open({
    ran: (...ids) => heard.push(...ids),
    changed: () => {},
    server: { put: () => Promise.reject(new Error("no network")) },
  });
  draft.type("Dear");
  draft.save();
  await vi.advanceTimersByTimeAsync(0);
  expect(draft.read().phase).toBe("unsaved");
  expect(heard.slice(-2)).toEqual(["failed", ran]);
  draft.stop();
});
