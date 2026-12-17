import { describe, expect, it } from 'vitest';
import { runOrder, type OrderAsked, type RunOrder } from './run-order.js';

const timed = (entries: Record<string, number>) => ({ recording: '/r/coverage.va', times: new Map(Object.entries(entries)) });
/** Hops from the change, as a run reads them. */
const away = (entries: Record<string, number>) => (file: string) => entries[file];

type Asked = Omit<OrderAsked<string>, 'path'>;
const run = (groups: readonly (readonly string[])[], asked: Asked): RunOrder<string> => runOrder(groups, { ...asked, path: (file) => file });
/** One group's files, in the order the rule starts them. */
const ordered = (files: readonly string[], asked: Asked): readonly string[] => run([files], asked).groups[0]!;

describe('the order a run starts its test files in', () => {
  it('starts the longest first when there is no change to measure from', () => {
    const times = timed({ a: 10, b: 40, c: 20 });

    expect(ordered(['a', 'b', 'c'], { times })).toEqual(['b', 'c', 'a']);
  });

  it('leaves the order to the runner when the record times none of the files, or was not read', () => {
    expect(run([['a', 'b']], { times: timed({ other: 5 }) }))
      .toEqual({ groups: [['a', 'b']], line: "variance-authority: files start in the runner's own order; /r/coverage.va holds no time for any of them" });
    expect(run([['a', 'b']], { times: { unread: 'nothing is recorded there' } }))
      .toEqual({ groups: [['a', 'b']], line: "variance-authority: files start in the runner's own order; no times at the record: nothing is recorded there" });
  });

  it('says which order it gave and the record it read', () => {
    const times = { ...timed({ a: 10, b: 40 }), commit: '0123456789abcdef' };

    expect(run([['a', 'b']], { times }).line).toBe('variance-authority: files start longest first, by the times recorded at 0123456789ab');
    expect(run([['a', 'b']], { times, hops: away({ a: 0 }) }).line)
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

    expect(run([['a', 'b']], { times, hops: away({ a: 3 }) }).line).toBe(`${longest}; none is within two imports of the change`);
    expect(run([['a', 'b']], { times, hops: { unread: 'no source index is published' } }).line)
      .toBe(`${longest}; how far each is from the change is not known: no source index is published`);
  });

  it('starts what failed last time before what is nearest the change', () => {
    const times = timed({ failed: 1, near: 90 });

    expect(ordered(['near', 'failed'], { times, hops: away({ near: 1 }), failed: (file) => file === 'failed' })).toEqual(['failed', 'near']);
  });

  it('orders each group by itself, and says what it did of them together', () => {
    const times = timed({ a: 10, b: 40, c: 20, d: 90 });
    const { groups, line } = run([['new'], ['a', 'b'], ['c', 'd']], { times, hops: away({ c: 1 }) });

    expect(groups).toEqual([['new'], ['b', 'a'], ['c', 'd']]);
    expect(line).toMatch(/^variance-authority: files start one import from the change first/);
  });

  it('hands back every file once for each time it was given', () => {
    const times = timed({ a: 10, b: 40 });

    expect(ordered(['a', 'b', 'a'], { times, hops: away({ a: 0 }) })).toEqual(['a', 'a', 'b']);
  });

  it('answers the same whatever order the files were found in', () => {
    const times = timed({ a: 10, b: 10, c: 10, d: 30 });
    const hops = away({ a: 1, b: 1 });

    expect(ordered(['d', 'c', 'b', 'a'], { times, hops })).toEqual(ordered(['a', 'b', 'c', 'd'], { times, hops }));
  });
});
