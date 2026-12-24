import type { OpenForm } from "./drafts";
import { createPage } from "./listings/page";
import type { Phase } from "./listings/shapes";

const LETTER = 120;
/** You type "Dear", stop until its save has started, and go on a moment later. */
const SCRIPT = [
  { letters: "Dear", from: 0 },
  { letters: " Anna", from: 960 },
];

export interface Request {
  readonly sent: string;
  readonly left: number;
  readonly arrived?: number;
}

export interface Moment {
  readonly at: number;
  readonly phase: Phase;
  /** The form counts as saved, and the server has another text. */
  readonly wrong: boolean;
}

/** What the page does around the form: it waits after a letter, asks whether the form is saved, and saves it. */
export type PageStep = "wait" | "ask" | "save";

export interface Frame {
  readonly now: number;
  readonly busy: boolean;
  readonly text: string;
  readonly server: string;
  readonly wrong: boolean;
  readonly phase: Phase;
  /** What ran inside the form the last time anything did. */
  readonly ran: readonly string[];
  /** What the page did in the last step; empty when the form changed by itself. */
  readonly page: readonly PageStep[];
  readonly letters: readonly number[];
  readonly requests: readonly Request[];
  readonly moments: readonly Moment[];
  readonly closed: boolean;
}

/** The saves that have left and not arrived. */
export const onItsWay = ({ requests }: Frame) => requests.filter(({ arrived }) => arrived === undefined);

export const BLANK: Frame = {
  now: 0,
  busy: false,
  text: "",
  server: "",
  wrong: false,
  phase: "saved",
  ran: [],
  page: [],
  letters: [],
  requests: [],
  moments: [{ at: 0, phase: "saved", wrong: false }],
  closed: false,
};

interface Options {
  readonly open: OpenForm;
  /** Read when a save leaves, so a change of latency holds for the next one. */
  readonly latency: () => number;
  readonly show: (frame: Frame) => void;
}

export interface Lab {
  type(text: string): void;
  play(): void;
  close(): void;
  /** The frame as it is now; the clock stands still while nothing is going on. */
  tick(): void;
  stop(): void;
}

/** Runs a form against a server that is `latency` away, and writes down what happens. */
export function createLab({ open, latency, show }: Options): Lab {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let script: ReturnType<typeof setTimeout>[] = [];
  let frame = BLANK;
  let startedAt = 0;
  let heard: string[] = [];
  let steps: PageStep[] = [];
  let acting = false;

  // The one timer of the lab. The waits are what the figure shows: the time a save spends on its
  // way, the pause the page makes before it saves, and the pace of the typing. Closing the tab ends them all.
  const later = (work: () => void, delay: number) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      work();
    }, delay);
    timers.add(timer);
    return timer;
  };
  const cancel = (timer: ReturnType<typeof setTimeout> | undefined) => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timers.delete(timer);
  };
  const cancelAll = () => {
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
  };
  const time = () => (frame.busy ? performance.now() - startedAt : frame.now);
  const wake = () => {
    if (frame.busy) return;
    startedAt = performance.now() - frame.now;
    frame = { ...frame, busy: true };
  };

  const draft = open({
    ran: (...ids) => heard.push(...ids),
    changed: () => {
      if (!acting) changed([]);
    },
    server: {
      put(sent) {
        const index = frame.requests.length;
        frame = { ...frame, requests: [...frame.requests, { sent, left: time() }] };
        return new Promise((resolve) => {
          later(() => {
            const requests = frame.requests.map((request, at) =>
              at === index ? { ...request, arrived: time() } : request,
            );
            frame = { ...frame, requests, server: sent };
            resolve();
          }, latency());
        });
      },
    },
  });

  /** Lets the page act, and shows what came of it once the page is done, with everything that ran. */
  function act(work: () => void, page: readonly PageStep[]) {
    acting = true;
    work();
    acting = false;
    changed(page);
  }

  function changed(page: readonly PageStep[]) {
    const { text, phase } = draft.read();
    const now = time();
    const wrong = phase === "saved" && text !== frame.server;
    const last = frame.moments[frame.moments.length - 1];
    const moments =
      last.phase === phase && last.wrong === wrong
        ? frame.moments
        : [...frame.moments, { at: now, phase, wrong }];
    frame = {
      ...frame, now, text, phase, wrong, moments, page,
      ran: heard.length > 0 ? heard : frame.ran,
      busy: timers.size > 0,
    };
    heard = [];
    show(frame);
  }

  const saveSoon = createPage(
    {
      get saved() {
        steps.push("ask");
        return draft.read().phase === "saved";
      },
      save() {
        steps.push("save");
        draft.save();
      },
    },
    {
      clearTimeout: cancel,
      setTimeout: (work, delay) =>
        later(() => {
          steps = [];
          act(work, steps);
        }, delay),
    },
  );

  function write(text: string) {
    wake();
    frame = { ...frame, letters: [...frame.letters, time()] };
    act(() => {
      draft.type(text);
      saveSoon();
    }, ["wait"]);
  }

  return {
    type(text) {
      // The reader takes the pen, so what was left of the script is not typed.
      script.forEach(cancel);
      script = [];
      write(text);
    },
    play() {
      wake();
      let text = "";
      for (const { letters, from } of SCRIPT) {
        [...letters].forEach((letter, index) => {
          text += letter;
          const upToHere = text;
          script.push(later(() => write(upToHere), from + index * LETTER));
        });
      }
      show(frame);
    },
    close() {
      cancelAll();
      frame = { ...frame, now: time(), busy: false, closed: true };
      show(frame);
    },
    tick() {
      if (!frame.busy) return;
      frame = { ...frame, now: time() };
      show(frame);
    },
    stop() {
      cancelAll();
      draft.stop();
    },
  };
}
