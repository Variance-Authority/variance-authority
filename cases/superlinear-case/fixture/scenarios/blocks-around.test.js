import { expect, test } from 'vitest';
import { chargeLines } from '../ours/blocks-around.js';
// One module of n one-line regions, and an edit that rewrites all its lines.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const module = { blocks: Array.from({ length: n }, (_, at) => ({ start: at + 1, end: at + 1 })) };
    expect(chargeLines(module, [{ start: 1, end: n }])[0]).toHaveLength(n);
  });
}
