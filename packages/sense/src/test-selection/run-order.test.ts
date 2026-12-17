import { describe, expect, it } from 'vitest';
import { runOrder, type OrderAsked } from './run-order.js';

const timed = (entries: Record<string, number>) => ({ recording: '/r/coverage.va', times: new Map(Object.entries(entries)) });
/** Hops from the change, as a run reads them. */
const away = (entries: Record<string, number>) => (file: string) => entries[file];

/** The files by name, in the order the rule starts them. */
const ordered = (files: readonly string[], asked: OrderAsked): readonly string[] | undefined =>
  runOrder(files, asked).order?.map((at) => files[at]!);

describe('the order a run starts its test files in', () => {
  it('starts the longest first when there is no change to measure from', () => {
    const times = timed({ a: 10, b: 40, c: 20 });

    expect(ordered(['a', 'b', 'c'], { times })).toEqual(['b', 'c', 'a']);
  });

  it('leaves the order to the runner when the record times none of the files, or was not read', () => {
    expect(runOrder(['a', 'b'], { times: timed({ other: 5 }) }))
      .toEqual({ line: "variance-authority: files start in the runner's own order; /r/coverage.va holds no time for any of them" });
    expect(runOrder(['a', 'b'], { times: { unread: 'nothing is recorded there' } }))
      .toEqual({ line: "variance-authority: files start in the runner's own order; no times at the record: nothing is recorded there" });
  });

  it('says which order it gave and the record it read', () => {
    const times = { ...timed({ a: 10, b: 40 }), commit: '0123456789abcdef' };

    expect(runOrder(['a', 'b'], { times }).line).toBe('variance-authority: files start longest first, by the times recorded at 0123456789ab');
    expect(runOrder(['a', 'b'], { times, hops: away({ a: 0 }) }).line)
      .toBe('variance-authority: files start one import from the change first, then two, then the rest, longest first in each, by the times recorded at 0123456789ab');
  });

  it('starts one import from the change first, then two, then the rest, the longest of each first', () => {
    const times = timed({ changed: 5, one: 30, two: 10, twoLong: 70, three: 40, slow: 900, quick: 1 });
    const hops = away({ changed: 0, one: 1, two: 2, twoLong: 2, three: 3 });

    expect(ordered(['quick', 'two', 'three', 'changed', 'slow', 'one', 'twoLong'], { times, hops }))
      .toEqual(['one', 'changed', 'twoLong', 'two', 'slow', 'three', 'quick']);
  });

  it('starts a file the record does not time among those as near as it, at the median time', () => {
    const times = timed({ near: 5, a: 10, b: 40, c: 20 });

    expect(ordered(['a', 'b', 'new', 'newNear', 'c', 'near'], { times, hops: away({ near: 1, newNear: 1 }) }))
      .toEqual(['newNear', 'near', 'b', 'c', 'new', 'a']);
  });

  it('says why when nothing is near: no file is, or the distances were not read', () => {
    const times = { ...timed({ a: 10, b: 40 }), commit: '0123456789abcdef' };
    const longest = 'variance-authority: files start longest first, by the times recorded at 0123456789ab';

    expect(runOrder(['a', 'b'], { times, hops: away({ a: 3 }) }).line).toBe(`${longest}; none is within two imports of the change`);
    expect(runOrder(['a', 'b'], { times, hops: { unread: 'no source index is published' } }).line)
      .toBe(`${longest}; how far each is from the change is not known: no source index is published`);
  });

  it('starts what failed last time before what is nearest the change', () => {
    const times = timed({ failed: 1, near: 90 });

    expect(ordered(['near', 'failed'], { times, hops: away({ near: 1 }), failed: (at) => at === 1 })).toEqual(['failed', 'near']);
  });

  it('hands back every position once, two copies of one file included', () => {
    const times = timed({ a: 10, b: 40 });

    expect([...runOrder(['a', 'b', 'a'], { times, hops: away({ a: 0 }) }).order!].sort()).toEqual([0, 1, 2]);
  });

  it('answers the same whatever order the files were found in', () => {
    const times = timed({ a: 10, b: 10, c: 10, d: 30 });
    const hops = away({ a: 1, b: 1 });

    expect(ordered(['d', 'c', 'b', 'a'], { times, hops })).toEqual(ordered(['a', 'b', 'c', 'd'], { times, hops }));
  });
});
