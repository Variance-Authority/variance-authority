/**
 * The order a run starts its test files in: one rule for Vitest, Jest,
 * Playwright and `node:test`. Rstest has no sequencer to say it to.
 *
 * The times are of an earlier run on some other machine, so the finish is an
 * estimate; a wrong one costs time and never a test.
 */

// compass: variance-authority.reach

import { codeUnitOrder } from '@variance-authority/core/segment';
import { longestFirst, priced } from '@variance-authority/core/shard';
import { recordedAt, untimedWhy } from './shard-placement.js';
import type { SuiteTimes } from './suite-selection.js';

/** How much later than longest first a run may finish for a nearer file to go sooner. */
const SLACK = 0.02;

export interface OrderAsked {
  readonly times: SuiteTimes;
  /** Import hops from the change to each file that has them (`SuiteSelection.hops`). */
  readonly hops?: ReadonlyMap<string, number>;
  /** How many files the runner runs at once. */
  readonly workers: number;
  /** Whether the runner remembers the file at this position failing. */
  readonly failed?: (at: number) => boolean;
}

/** The order to start a run's files in, and the line that tells its reader. */
export interface RunOrder {
  /** Positions in the order to start them; absent when the runner's own order stands. */
  readonly order?: readonly number[];
  /** What was decided and from what, for the run to say once. */
  readonly line: string;
}

/**
 * The positions of `files` in the order to start them, or none when the record
 * times none of them. A failed file goes first, then one the record does not
 * time, priced at the median. Then the nearest to the change, quickest first,
 * while the run still finishes within {@link SLACK} of longest first; the
 * longest otherwise. One worker finishes at the same time under any order, so
 * there the nearest always goes next.
 */
export function runOrder(files: readonly string[], asked: OrderAsked): RunOrder {
  const recorded = asked.times;
  const cost = 'unread' in recorded ? undefined : priced(files.map((key) => ({ key, costs: [recorded.times.get(key)] })));
  if (cost === undefined || 'unread' in recorded) {
    return { line: `variance-authority: files start in the runner's own order; ${untimedWhy(recorded)}` };
  }
  const { times } = recorded;
  const line = (first: string) => `variance-authority: files start ${first} first, by the times recorded at ${recordedAt(recorded)}`;

  const longest = longestFirst(files, cost);
  const failed = longest.filter((at) => asked.failed?.(at) === true);
  const leading = new Set(failed);
  for (const at of longest) if (!times.has(files[at]!)) leading.add(at);
  const order = [...leading];
  const rest = longest.filter((at) => !leading.has(at));
  const { hops } = asked;
  const near = hops === undefined ? [] : rest.filter((at) => hops.has(files[at]!));
  if (near.length === 0) return { order: [...order, ...rest], line: line('longest') };
  // Hops alone, and no tier for the change's own package as a budget has: a budget decides what is left out, this only what waits.
  near.sort((one, other) =>
    hops!.get(files[one]!)! - hops!.get(files[other]!)! || cost[one]! - cost[other]! || codeUnitOrder(files[one]!, files[other]!));

  const queue = new Queue(rest, cost, asked.workers, order);
  for (const at of near) {
    if (queue.taken.has(at)) continue;
    while (!queue.taken.has(at) && !queue.inTime(at)) order.push(queue.takeLongest());
    if (queue.taken.has(at)) continue;
    queue.take(at);
    order.push(at);
  }
  return { order: [...order, ...rest.filter((at) => !queue.taken.has(at))], line: line('nearest the change') };
}

/** The one line a run of several projects says: the first that was ordered, else why none was. */
export function lineOf(given: readonly RunOrder[]): { readonly line?: string } {
  const said = given.find(({ order }) => order !== undefined) ?? given[0];
  return said === undefined ? {} : { line: said.line };
}

/** The files still to start, longest first, and when each worker is next free. */
class Queue {
  readonly taken = new Set<number>();
  readonly #longest: readonly number[];
  readonly #cost: readonly number[];
  readonly #free: number[];
  /** Every file's cost, the started ones' included. */
  readonly #total: number;
  readonly #latest: number;
  #head = 0;

  constructor(longest: readonly number[], cost: readonly number[], workers: number, started: readonly number[]) {
    this.#longest = longest;
    this.#cost = cost;
    this.#free = Array.from({ length: Math.max(1, Math.min(workers, cost.length)) }, () => 0);
    this.#total = cost.reduce((sum, one) => sum + one, 0);
    for (const at of started) run(this.#free, cost[at]!);
    const finish = [...this.#free];
    for (const at of longest) run(finish, cost[at]!);
    this.#latest = Math.max(...finish) * (1 + SLACK);
  }

  take(at: number): void {
    this.taken.add(at);
    run(this.#free, this.#cost[at]!);
  }

  takeLongest(): number {
    while (this.taken.has(this.#longest[this.#head]!)) this.#head++;
    const at = this.#longest[this.#head]!;
    this.take(at);
    return at;
  }

  /**
   * Whether the run still finishes in time when `next` starts now and the rest
   * follow longest first. Read until it is settled: with files no longer than
   * `cost` left, no worker ends past an even share plus `cost`, less the part
   * of it that share already holds, so the many short files are never walked.
   */
  inTime(next: number): boolean {
    const free = [...this.#free];
    const workers = free.length;
    if (run(free, this.#cost[next]!) > this.#latest) return false;
    for (let from = this.#head; from < this.#longest.length; from++) {
      const at = this.#longest[from]!;
      if (at === next || this.taken.has(at)) continue;
      const cost = this.#cost[at]!;
      if (this.#total / workers + cost * (1 - 1 / workers) <= this.#latest) break;
      if (run(free, cost) > this.#latest) return false;
    }
    return true;
  }
}

/** Give the worker free first a file of `cost`, and answer when it ends. */
function run(free: number[], cost: number): number {
  let first = 0;
  for (let worker = 1; worker < free.length; worker++) if (free[worker]! < free[first]!) first = worker;
  return (free[first] = free[first]! + cost);
}
