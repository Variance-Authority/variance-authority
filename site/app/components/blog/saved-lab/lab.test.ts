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
  it("is the edges XState reports", async () => {
    expect((await play("graph", REPAIRED, 900)).ran).toEqual(
      new Set([
        "saved:TYPE:unsaved", "unsaved:TYPE:unsaved", "unsaved:SAVE:saving",
        "saving:TYPE:saving", "saving:done:unsaved", "saving:done:saved",
        "saved:TYPE", "unsaved:TYPE", "unsaved:SAVE", "saving:TYPE", "saving:done", "put",
      ]),
    );
  });

  it("is the faste handlers that were called", async () => {
    expect((await play("phases", REPAIRED, 900)).ran).toEqual(new Set([
        "write:saved", "write:unsaved", "write:saving", "type:saved", "save:unsaved", "arrived:saving",
        "write", "type", "save", "arrived", "put",
      ]));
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
  expect(frame.requests).toEqual([{ sent: "Dear", left: expect.any(Number) }]);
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

it("stands still while nothing is going on", async () => {
  const show = vi.fn();
  const lab = createLab({ open: FORMS.code[REPAIRED].open, latency: () => 900, show });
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
  const draft = FORMS[kind][REPAIRED].open({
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
