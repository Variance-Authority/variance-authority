/**
 * Scoring the story detectors against the inventory: which label each mark
 * names, whether a case's marks still match its table, and precision and
 * recall per signal over every case.
 */

/** A detector's answer that points at superlinear work, whether or not it says the code does it. */
export const SIGNALS = ['growth', 'growth:hidden', 'repeats', 'amplifiers:quadratic', 'amplifiers:driven', 'amplifiers:growing'] as const;
export type Signal = (typeof SIGNALS)[number];

/** One row a detector marked, by the names of the functions it gives. */
export interface Mark {
  readonly signal: Signal;
  readonly caller?: string;
  readonly callee: string;
}

/** A place in a case, and whether superlinear work really happens there. */
export interface Label {
  readonly id: string;
  /** The end of the function's name, as a story names it: `Items/_update` matches `lib/Items/_update`. */
  readonly callee: string;
  /** Given, a mark matches only where its caller's name ends so; absent, only a mark with no caller, such as the runner's. */
  readonly caller?: string;
  readonly real: boolean;
  /** Why a mark here is false, for a label that is not real. */
  readonly class?: string;
}

/** A case as the scorer reads it: its labels, and the labels each signal marks today. */
export interface Labelled {
  readonly id: string;
  readonly labels: readonly Label[];
  readonly marks: Readonly<Record<Signal, readonly string[]>>;
}

export interface Judged {
  /** The labels each signal marked, in the order of the case's labels. */
  readonly marked: Readonly<Record<Signal, readonly string[]>>;
  /** Marks no label of the case holds: the case must label them. */
  readonly unlabelled: readonly Mark[];
  /** Signals whose marks differ from the case's table. */
  readonly differs: readonly { readonly signal: Signal; readonly expected: readonly string[]; readonly actual: readonly string[] }[];
}

const endsAt = (name: string, end: string) => name === end || name.endsWith(`/${end}`) || name.endsWith(`#${end}`);

const matches = (label: Label, mark: Mark) =>
  endsAt(mark.callee, label.callee) && (label.caller === undefined ? mark.caller === undefined : mark.caller !== undefined && endsAt(mark.caller, label.caller));

/**
 * What the detectors' marks say about one case, against its table. `repeats` names a top loop in every story,
 * so it is read as a ranking: on a case where nothing is superlinear, its top claims nothing.
 */
export function judge(labelled: Labelled, marks: readonly Mark[]): Judged {
  const unlabelled: Mark[] = [];
  const hit = new Map<Signal, Set<string>>(SIGNALS.map((signal) => [signal, new Set()]));
  const ranked = labelled.labels.some((label) => label.real);
  for (const mark of marks) {
    if (mark.signal === 'repeats' && !ranked) continue;
    const label = labelled.labels.find((one) => matches(one, mark));
    if (label === undefined) unlabelled.push(mark);
    else hit.get(mark.signal)!.add(label.id);
  }
  const order = (ids: Set<string>) => labelled.labels.map(({ id }) => id).filter((id) => ids.has(id));
  const marked = Object.fromEntries(SIGNALS.map((signal) => [signal, order(hit.get(signal)!)])) as Record<Signal, string[]>;
  const differs = SIGNALS.flatMap((signal) => {
    const expected = order(new Set(labelled.marks[signal]));
    const actual = marked[signal];
    return expected.join() === actual.join() ? [] : [{ signal, expected, actual }];
  });
  return { marked, unlabelled, differs };
}

export interface Scored {
  /** Real labels the signal marked. */
  readonly real: number;
  /** Labels the signal marked where no superlinear work happens. */
  readonly falseMarks: number;
  /** Cases with a real label where the signal marked at least one of them. */
  readonly found: number;
  /** Cases with a real label where the signal marked none. */
  readonly missed: number;
  /** Of the places marked, the real share. Absent where the signal marked nothing, and for `repeats`, which ranks and does not judge. */
  readonly precision: number | undefined;
  /** Of the cases with superlinear work, the share found. Absent where no case has any. */
  readonly recall: number | undefined;
}

/** Per signal over every case: precision counts the labelled places marked, recall counts cases, since one place found is the case found. */
export function score(cases: readonly Labelled[], judged: Readonly<Record<string, Judged>>): Record<Signal, Scored> {
  return Object.fromEntries(
    SIGNALS.map((signal) => {
      let real = 0;
      let falseMarks = 0;
      let found = 0;
      let missed = 0;
      for (const one of cases) {
        const marked = new Set(judged[one.id]?.marked[signal] ?? []);
        const reals = one.labels.filter((label) => label.real);
        const hit = reals.filter((label) => marked.has(label.id)).length;
        real += hit;
        falseMarks += one.labels.filter((label) => !label.real && marked.has(label.id)).length;
        if (reals.length > 0 && hit > 0) found += 1;
        else if (reals.length > 0) missed += 1;
      }
      const precision = signal === 'repeats' || real + falseMarks === 0 ? undefined : real / (real + falseMarks);
      const recall = found + missed === 0 ? undefined : found / (found + missed);
      return [signal, { real, falseMarks, found, missed, precision, recall }];
    }),
  ) as Record<Signal, Scored>;
}

/** The size a story ran at, from its test's name `n <size>`. */
export const sizeOf = (name: string): number => Number(name.slice('n '.length));

/**
 * How the work grows with the size, from the visits of a case's stories at doubling sizes:
 * the step between the last two sizes over the step before it, so the fixed cost of the test drops out.
 * 1 is linear, 2 a square. Absent under three sizes, or where a step did not grow.
 */
export function exponent(readings: readonly { readonly size: number; readonly visits: number }[]): number | undefined {
  const sorted = [...readings].sort((a, b) => a.size - b.size);
  if (sorted.length < 3) return undefined;
  const [first, second, third] = sorted.slice(-3) as [(typeof sorted)[0], (typeof sorted)[0], (typeof sorted)[0]];
  const before = second.visits - first.visits;
  const after = third.visits - second.visits;
  if (before <= 0 || after <= 0) return undefined;
  return Math.log(after / before) / Math.log(third.size / second.size);
}

/**
 * Every marked row a detector found. A detector ranks its marked rows first, so an answer cut at the rows shown
 * still holds them all when its last row is unmarked; one cut on a marked row is refused, since a mark past the cut
 * would go unlabelled and unscored.
 */
export function foundAll<Row>(answer: { found: Row[]; more?: number }, asked: string, marked: (row: Row) => boolean): Row[] {
  const last = answer.found.at(-1);
  if (answer.more !== undefined && last !== undefined && marked(last))
    throw new Error(`${asked} left ${answer.more} rows out after a marked one; the gate scores every mark`);
  return answer.found;
}
