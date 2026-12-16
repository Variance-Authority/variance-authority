import { describe, expect, it } from 'vitest';
import { runOrder, type OrderAsked } from './run-order.js';

const timed = (entries: Record<string, number>) => ({ recording: '/r/coverage.va', times: new Map(Object.entries(entries)) });

/** The files by name, in the order the rule starts them. */
const ordered = (files: readonly string[], asked: OrderAsked): readonly string[] | undefined =>
  runOrder(files, asked).order?.map((at) => files[at]!);

/** When each file ends, and the run, when every free worker takes the next file. */
function played(order: readonly string[], cost: ReadonlyMap<string, number>, workers: number) {
  const lanes = Array.from({ length: workers }, () => 0);
  const ends = order.map((file) => {
    const free = lanes.indexOf(Math.min(...lanes));
    return [file, (lanes[free]! += cost.get(file)!)] as const;
  });
  return { ends: new Map(ends), finish: Math.max(...lanes) };
}

describe('the order a run starts its test files in', () => {
  it('starts the longest first when there is no change to measure from', () => {
    const times = timed({ a: 10, b: 40, c: 20 });

    expect(ordered(['a', 'b', 'c'], { times, workers: 2 })).toEqual(['b', 'c', 'a']);
  });

  it('leaves the order to the runner when the record times none of the files, or was not read', () => {
    expect(runOrder(['a', 'b'], { times: timed({ other: 5 }), workers: 2 }))
      .toEqual({ line: "variance-authority: files start in the runner's own order; /r/coverage.va holds no time for any of them" });
    expect(runOrder(['a', 'b'], { times: { unread: 'nothing is recorded there' }, workers: 2 }))
      .toEqual({ line: "variance-authority: files start in the runner's own order; no times at the record: nothing is recorded there" });
  });

  it('says which order it gave and the record it read', () => {
    const times = { ...timed({ a: 10, b: 40 }), commit: '0123456789abcdef' };

    expect(runOrder(['a', 'b'], { times, workers: 2 }).line).toBe('variance-authority: files start longest first, by the times recorded at 0123456789ab');
    expect(runOrder(['a', 'b'], { times, workers: 2, hops: new Map([['a', 0]]) }).line)
      .toBe('variance-authority: files start nearest the change first, by the times recorded at 0123456789ab');
  });

  it('starts the nearest first, the quickest of them before the others, when one worker runs them all', () => {
    const times = timed({ far: 90, one: 30, zero: 50, quick: 10 });
    const hops = new Map([['far', 4], ['one', 1], ['zero', 0], ['quick', 1]]);

    expect(ordered(['far', 'one', 'zero', 'quick'], { times, hops, workers: 1 })).toEqual(['zero', 'quick', 'one', 'far']);
  });

  it('starts a long far file ahead of a near one when the run would otherwise finish over 2% later', () => {
    const times = timed({ long: 100, n1: 25, n2: 25, n3: 25, n4: 25 });
    const hops = new Map([['n1', 0], ['n2', 0], ['n3', 0], ['n4', 0]]);

    expect(ordered(['n1', 'n2', 'n3', 'n4', 'long'], { times, hops, workers: 2 })).toEqual(['n1', 'long', 'n2', 'n3', 'n4']);
  });

  it('runs a near file first where the long far one still ends in time', () => {
    const times = timed({ long: 100, near: 1, f1: 50, f2: 49 });

    expect(ordered(['f1', 'f2', 'long', 'near'], { times, hops: new Map([['near', 0]]), workers: 2 })).toEqual(['near', 'long', 'f1', 'f2']);
  });

  it('starts what failed last time first, then what the record does not time', () => {
    const times = timed({ a: 10, b: 40, c: 20 });

    expect(ordered(['a', 'b', 'new', 'c'], { times, workers: 2, failed: (at) => at === 0 })).toEqual(['a', 'new', 'b', 'c']);
  });

  it('counts a file that failed last time against the run before it places the near ones', () => {
    const times = timed({ failed: 100, long: 100, n1: 50, n2: 50 });
    const asked = { times, hops: new Map([['n1', 0], ['n2', 0]]), workers: 2 };

    expect(ordered(['failed', 'long', 'n1', 'n2'], { ...asked, failed: (at) => at === 0 })).toEqual(['failed', 'n1', 'long', 'n2']);
  });

  it('hands back every position once, two copies of one file included', () => {
    const times = timed({ a: 10, b: 40 });

    expect([...runOrder(['a', 'b', 'a'], { times, hops: new Map([['a', 0]]), workers: 2 }).order!].sort()).toEqual([0, 1, 2]);
  });

  it('answers the same whatever order the files were found in', () => {
    const times = timed({ a: 10, b: 10, c: 10, d: 30 });
    const hops = new Map([['a', 1], ['b', 1]]);

    expect(ordered(['d', 'c', 'b', 'a'], { times, hops, workers: 2 })).toEqual(ordered(['a', 'b', 'c', 'd'], { times, hops, workers: 2 }));
  });

  // Drawn rather than chosen: the bound is a claim about every suite, and the
  // signal a claim about most.
  it('finishes within 2% of longest first, and ends near files sooner, over drawn suites', () => {
    let seed = 7;
    const draw = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let sooner = 0;
    for (let round = 0; round < 200; round++) {
      const workers = 1 + Math.floor(draw() * 6);
      const cost = new Map(Array.from({ length: 40 }, (_, at) => [`t${at}`, Math.ceil(1000 * draw() ** 4) + 1] as const));
      const files = [...cost.keys()];
      const near = files.filter(() => draw() < 0.3);
      const times = { recording: '/r', times: cost };
      const longest = played(ordered(files, { times, workers })!, cost, workers);
      const mixed = played(ordered(files, { times, workers, hops: new Map(near.map((file) => [file, 1])) })!, cost, workers);
      const mean = (run: typeof mixed) => near.reduce((sum, file) => sum + run.ends.get(file)!, 0);

      expect(mixed.finish).toBeLessThanOrEqual(longest.finish * 1.02);
      if (mean(mixed) <= mean(longest)) sooner++;
    }
    expect(sooner).toBeGreaterThan(190);
  });
});
