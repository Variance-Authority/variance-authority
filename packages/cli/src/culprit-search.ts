// compass: variance-authority.reach
/**
 * The search for the commit at which each test file started failing.
 *
 * A bisect over the line from a tree every file passes on to one every file
 * fails on, split where the weight of the suspects halves rather than their
 * number, so the commits the record reached are tried first and the others are
 * still tried. Files that part at a tree go on apart, each with its own window.
 */

/** How one file's runs on one tree ended; nothing ran where the tree does not hold the file. */
export interface Tally {
  readonly passed: number;
  readonly failed: number;
}

/** What the search ends with for the files it names. */
export type Found =
  /** They fail at `first` and not at the tree before it. */
  | { readonly kind: 'first'; readonly files: readonly string[]; readonly first: number }
  /** They started failing after `after` and by `until`, and no tree between could be made ready. */
  | { readonly kind: 'between'; readonly files: readonly string[]; readonly after: number; readonly until: number }
  /** It passed and failed on the tree `at`. */
  | { readonly kind: 'mixed'; readonly files: readonly [string]; readonly at: number };

/** Runs `files` one by one on the tree at a place of the line; undefined when that tree could not be made ready. */
export type Probe<Question, Answer> = (at: number, files: readonly string[]) => Generator<Question, ReadonlyMap<string, Tally> | undefined, Answer>;

/**
 * Finds where each of `files` started failing between `low`, where none fails,
 * and `high`, where all do. `weights` holds one weight for each place of the
 * line, that of the commit which made its tree. What a probe asks, whoever
 * drives the search answers.
 */
export function* startedFailing<Question, Answer>(files: readonly string[], low: number, high: number, weights: readonly number[], probe: Probe<Question, Answer>): Generator<Question, readonly Found[], Answer> {
  const unready = new Set<number>();
  const mixed: Found[] = [];
  let [group, after, until] = [files, low, high];
  while (group.length > 0) {
    const middle = halfway(after, until, weights, unready);
    if (middle === undefined) {
      return [...mixed, until - after === 1 ? { kind: 'first', files: group, first: until } : { kind: 'between', files: group, after, until }];
    }
    const tallies = yield* probe(middle, group);
    if (tallies === undefined) {
      unready.add(middle);
      continue;
    }
    const isMixed = (file: string) => tallies.get(file)!.passed > 0 && tallies.get(file)!.failed > 0;
    mixed.push(...group.filter(isMixed).map((file): Found => ({ kind: 'mixed', files: [file], at: middle })));
    const steady = group.filter((file) => !isMixed(file));
    const failing = steady.filter((file) => tallies.get(file)!.failed > 0);
    const others = steady.filter((file) => tallies.get(file)!.failed === 0);
    if (failing.length > 0 && others.length > 0) {
      return [...mixed, ...(yield* startedFailing(failing, after, middle, weights, probe)), ...(yield* startedFailing(others, middle, until, weights, probe))];
    }
    group = steady;
    if (failing.length > 0) until = middle;
    else after = middle;
  }
  return mixed;
}

/** The place strictly between the two that leaves the nearest to half the suspects' weight on each side; undefined when none is left to try. */
function halfway(after: number, until: number, weights: readonly number[], unready: ReadonlySet<number>): number | undefined {
  const total = weights.slice(after + 1, until + 1).reduce((sum, weight) => sum + weight, 0);
  let best: { readonly at: number; readonly off: number } | undefined;
  let before = 0;
  for (let at = after + 1; at < until; at += 1) {
    before += weights[at]!;
    const off = Math.abs(2 * before - total);
    if (!unready.has(at) && (best === undefined || off < best.off)) best = { at, off };
  }
  return best?.at;
}
