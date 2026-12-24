import { createDraft, type Corner, type Draft, type Kind } from "./drafts";

/** The page saves this long after the last change, while the corner doesn't say "Saved". */
export const AUTOSAVE_AFTER = 500;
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
  readonly corner: Corner;
  /** The corner says "Saved" and the server has another text. */
  readonly wrong: boolean;
}

export interface Frame {
  readonly now: number;
  readonly busy: boolean;
  readonly text: string;
  readonly server: string;
  readonly corner: Corner;
  readonly wrong: boolean;
  readonly phase: string;
  /** What ran inside the form the last time anything did. */
  readonly ran: readonly string[];
  readonly letters: readonly number[];
  readonly requests: readonly Request[];
  readonly moments: readonly Moment[];
  readonly closed: boolean;
}

export const BLANK: Frame = {
  now: 0,
  busy: false,
  text: "",
  server: "",
  corner: "Saved",
  wrong: false,
  phase: "saved",
  ran: [],
  letters: [],
  requests: [],
  moments: [{ at: 0, corner: "Saved", wrong: false }],
  closed: false,
};

interface Options {
  readonly kind: Kind;
  readonly repaired: boolean;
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

/** Runs one way of writing the form against a server that is `latency` away, and writes down what happens. */
export function createLab({ kind, repaired, latency, show }: Options): Lab {
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let autosave: ReturnType<typeof setTimeout> | undefined;
  let frame = BLANK;
  let startedAt = 0;
  let heard: string[] = [];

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
  const time = () => (frame.busy ? performance.now() - startedAt : frame.now);
  const wake = () => {
    if (frame.busy) return;
    startedAt = performance.now() - frame.now;
    frame = { ...frame, busy: true };
  };

  const draft: Draft = createDraft(kind, {
    repaired,
    ran: (...ids) => heard.push(...ids),
    server: {
      put(sent) {
        const index = frame.requests.length;
        frame = { ...frame, requests: [...frame.requests, { sent, left: time() }] };
        const arrive = () => {
          const requests = frame.requests.map((request, at) =>
            at === index ? { ...request, arrived: time() } : request,
          );
          frame = { ...frame, requests, server: sent };
          // The form hears about it in its own promise callbacks, which run before this.
          later(() => changed(false), 0);
        };
        const delay = latency();
        if (delay === 0) {
          arrive();
          return Promise.resolve();
        }
        return new Promise((resolve) => {
          later(() => {
            arrive();
            resolve();
          }, delay);
        });
      },
    },
  });

  function changed(typed: boolean) {
    const { text, corner, phase } = draft.read();
    const now = time();
    const wrong = corner === "Saved" && text !== frame.server;
    const last = frame.moments[frame.moments.length - 1];
    const moments =
      last.corner === corner && last.wrong === wrong
        ? frame.moments
        : [...frame.moments, { at: now, corner, wrong }];
    if (typed || (autosave === undefined && corner === "Not saved")) {
      cancel(autosave);
      autosave = later(() => {
        autosave = undefined;
        if (draft.read().corner !== "Saved") draft.save();
        changed(false);
      }, AUTOSAVE_AFTER);
    }
    frame = {
      ...frame, now, text, corner, phase, wrong, moments,
      ran: heard.length > 0 ? heard : frame.ran,
      busy: timers.size > 0,
    };
    heard = [];
    show(frame);
  }

  function type(text: string) {
    if (frame.closed || text === frame.text) return;
    wake();
    draft.type(text);
    frame = { ...frame, letters: [...frame.letters, time()] };
    changed(true);
  }

  return {
    type,
    play() {
      wake();
      let text = "";
      for (const { letters, from } of SCRIPT) {
        [...letters].forEach((letter, index) => {
          text += letter;
          const upToHere = text;
          later(() => type(upToHere), from + index * LETTER);
        });
      }
      show(frame);
    },
    close() {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      frame = { ...frame, now: time(), busy: false, closed: true };
      show(frame);
    },
    tick() {
      if (!frame.busy) return;
      frame = { ...frame, now: time() };
      show(frame);
    },
    stop() {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
      draft.stop();
    },
  };
}
