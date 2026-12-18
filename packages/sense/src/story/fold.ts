/**
 * A route with its loops drawn once.
 *
 * A case that walks a list of a thousand passes through the loop body a
 * thousand times, and the tape keeps every pass, because the tape's job is to
 * lose nothing. A route is for seeing where the code went, not for replaying
 * it: a loop is drawn once, marked as a loop with how many times it went round,
 * and each step in it stands for every pass — the caller's `merge` says what
 * two passes of one step add up to.
 *
 * ## What folds
 *
 * A tandem repeat: the same run of steps, back to back, two or more times,
 * with a body of at most {@link PERIOD} steps. The fold takes every repeat one
 * step long across the whole route, then two, and so on, and starts again from
 * one whenever anything folded. Shortest first is what folds a loop inside a
 * loop from the inside out: once the inner loop is one step, two passes of the
 * outer loop are the same steps however many times the inner one went round —
 * once included, because a loop of one step is drawn as that step.
 *
 * A fold changes the route only at the step it leaves, so after one, only the
 * windows that hold a step left since a period last swept can hold a repeat of
 * that period: the restart from one reads those windows, not the whole route
 * again, and the work stays a bounded number of comparisons for each token
 * however many loops fold in turn.
 *
 * The answer is one reading, not the shortest: a repeat that starts mid-pass
 * reads as a pass and a remainder. Counts are over the whole route: a loop
 * inside a loop says how many times it went round in all, not per pass of the
 * outer one.
 */

/** The longest body a repeat can have, in steps. */
export const PERIOD = 64;

/** One step of a route: a token as the caller gave it, or steps that ran again and again. */
export type Step<T> = { readonly token: T } | { readonly repeat: readonly Step<T>[]; readonly times: number };

/**
 * Fold `tokens` into steps.
 *
 * @param keyOf What makes two tokens the same step. Two tokens with one key are
 * folded together.
 * @param merge The one token that stands for two folded together, under their
 * key; the first, when the caller keeps no count.
 */
export function foldSteps<T>(
  tokens: readonly T[],
  keyOf: (token: T) => string,
  merge: (kept: T, folded: T) => T = (kept) => kept,
): Step<T>[] {
  return foldCounted(tokens, keyOf, merge).steps;
}

/**
 * {@link foldSteps}, with how many times it compared the shapes of two steps:
 * the work of the fold, which stays a bounded number of comparisons for each
 * token however many loops the route nests.
 */
export function foldCounted<T>(
  tokens: readonly T[],
  keyOf: (token: T) => string,
  merge: (kept: T, folded: T) => T = (kept) => kept,
): { steps: Step<T>[]; compared: number } {
  const work = { compared: 0 };
  // A step's shape: one number for each key, and for each body of shapes. A
  // loop of one step has the shape of that step, and passes added together
  // keep the shape they share, so every shape is known from the steps it folds.
  let next = 0;
  const keys = new Map<string, number>();
  const bodies = new Map<string, number>();
  const idOf = (key: string, ids: Map<string, number>): number => {
    let id = ids.get(key);
    if (id === undefined) ids.set(key, (id = next++));
    return id;
  };
  const steps: Step<T>[] = tokens.map((token) => ({ token }));
  const shapes = tokens.map((token) => idOf(keyOf(token), keys));
  // The steps each period has still to read: every step, until the period has
  // swept the route once; after that, only the steps folds have left since.
  const unread: (number[] | undefined)[] = [];
  for (let period = 1; period <= PERIOD; period += 1) {
    const starts = repeatsAt(shapes, period, unread[period], work);
    unread[period] = [];
    if (starts.length === 0) continue;
    const folded = foldAt(steps, shapes, period, starts, merge, (body) => idOf(body, bodies), work);
    for (let other = 1; other <= PERIOD; other += 1) {
      const left = unread[other];
      if (left !== undefined) unread[other] = joined(left.map((at) => moved(folded.moves, at)), folded.left);
    }
    period = 0;
  }
  return { steps, compared: work.compared };
}

/**
 * Where a repeat of `period` steps starts, left to right. A repeat that holds
 * none of the `unread` steps was read before and held no repeat then, so only
 * the windows around an unread step are read again — and only where the step
 * matches the step a period away, since a repeat holds every step twice.
 */
function repeatsAt(shapes: readonly number[], period: number, unread: readonly number[] | undefined, work: { compared: number }): number[] {
  const starts: number[] = [];
  const last = shapes.length - 2 * period;
  if (last < 0) return starts;
  const sweep = (from: number, to: number): void => {
    let run = 0;
    for (let at = from; at < to + period; at += 1) {
      work.compared += 1;
      run = shapes[at] === shapes[at + period] ? run + 1 : 0;
      if (run >= period) starts.push(at - period + 1);
    }
  };
  if (unread === undefined) {
    sweep(0, last);
    return starts;
  }
  const windows: [number, number][] = [];
  for (const at of unread) {
    work.compared += 2;
    if (shapes[at] === shapes[at + period]) windows.push([at - period + 1, at]);
    if (shapes[at] === shapes[at - period]) windows.push([at - 2 * period + 1, at - period]);
  }
  windows.sort((a, b) => a[0] - b[0]);
  let from = -1;
  let to = -2;
  for (const [low, high] of windows) {
    const start = Math.max(low, 0);
    const end = Math.min(high, last);
    if (start > end) continue;
    if (start <= to + 1) to = Math.max(to, end);
    else {
      if (from <= to) sweep(from, to);
      from = start;
      to = end;
    }
  }
  if (from >= 0 && from <= to) sweep(from, to);
  return starts;
}

/** A fold of the steps from `from` up to `to` into the one step at `at`. */
interface Move {
  readonly from: number;
  readonly to: number;
  readonly at: number;
}

/** Where step `at` stands after the folds `moves`, which run left to right. */
function moved(moves: readonly Move[], at: number): number {
  let low = 0;
  let high = moves.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (moves[middle]!.from <= at) low = middle + 1;
    else high = middle;
  }
  if (low === 0) return at;
  const move = moves[low - 1]!;
  return at < move.to ? move.at : move.at + 1 + at - move.to;
}

/** Two ascending lists as one, each step once. */
function joined(left: readonly number[], right: readonly number[]): number[] {
  const out: number[] = [];
  let l = 0;
  let r = 0;
  while (l < left.length || r < right.length) {
    const next = r >= right.length || (l < left.length && left[l]! <= right[r]!) ? left[l++]! : right[r++]!;
    if (out.length === 0 || out[out.length - 1] !== next) out.push(next);
  }
  return out;
}

/**
 * Every repeat of exactly `period` steps, left to right from the `starts` where
 * one begins, each drawn as its passes added together, in place: the folds
 * made, and the steps they left.
 */
function foldAt<T>(
  steps: Step<T>[],
  shapes: number[],
  period: number,
  starts: readonly number[],
  merge: (kept: T, folded: T) => T,
  bodyOf: (shapes: string) => number,
  work: { compared: number },
): { moves: Move[]; left: number[] } {
  const moves: Move[] = [];
  const left: number[] = [];
  let at = starts[0]!;
  let kept = at;
  for (const start of starts) {
    if (start < at) continue;
    for (; at < start; at += 1, kept += 1) {
      steps[kept] = steps[at]!;
      shapes[kept] = shapes[at]!;
    }
    let times = 2;
    while (at + (times + 1) * period <= steps.length && same(shapes, at, at + times * period, period, work)) times += 1;
    let body = steps.slice(at, at + period);
    for (let pass = 1; pass < times; pass += 1) {
      const begin = at + pass * period;
      body = body.map((step, offset) => added(step, steps[begin + offset]!, merge));
    }
    moves.push({ from: at, to: at + times * period, at: kept });
    left.push(kept);
    shapes[kept] = period === 1 ? shapes[at]! : bodyOf(shapes.slice(at, at + period).join(','));
    steps[kept] = body.length === 1 && 'repeat' in body[0]! ? body[0]! : { repeat: body, times };
    kept += 1;
    at += times * period;
  }
  for (; at < steps.length; at += 1, kept += 1) {
    steps[kept] = steps[at]!;
    shapes[kept] = shapes[at]!;
  }
  steps.length = kept;
  shapes.length = kept;
  return { moves, left };
}

/**
 * Two steps of one shape added together. A loop of one step has the shape of
 * that step, so a pass can meet a loop of it: the pass is one more time round.
 */
function added<T>(kept: Step<T>, folded: Step<T>, merge: (kept: T, folded: T) => T): Step<T> {
  if ('token' in kept && 'token' in folded) return { token: merge(kept.token, folded.token) };
  if ('repeat' in kept && 'repeat' in folded && kept.repeat.length === folded.repeat.length) {
    return {
      repeat: kept.repeat.map((step, at) => added(step, folded.repeat[at]!, merge)),
      times: kept.times + folded.times,
    };
  }
  if ('repeat' in kept) return { repeat: [added(kept.repeat[0]!, folded, merge)], times: kept.times + 1 };
  if ('repeat' in folded) return { repeat: [added(kept, folded.repeat[0]!, merge)], times: folded.times + 1 };
  return kept;
}

function same(shapes: readonly number[], left: number, right: number, length: number, work: { compared: number }): boolean {
  for (let offset = 0; offset < length; offset += 1) {
    work.compared += 1;
    if (shapes[left + offset] !== shapes[right + offset]) return false;
  }
  return true;
}
