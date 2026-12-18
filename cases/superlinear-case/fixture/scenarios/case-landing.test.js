import { expect, test } from 'vitest';
import { landCases } from '../ours/case-landing.js';
// n shards of four cases each, landed into one record in turn.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const shards = Array.from({ length: n }, (_, shard) => Array.from({ length: 4 }, (_, at) => ({ name: `c${shard}-${at}`, ran: [shard, at] })));
    expect(landCases(shards).split('\n')).toHaveLength(4 * n);
  });
}
