import { expect, test } from 'vitest';
import { held } from '../ours/carry-namer.js';
// A walk over n regions, each its own block with one label.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const regions = Array.from({ length: n }, (_, at) => ({ ordinal: at, owner: at === 0 ? undefined : 0, startLine: at + 1, endLine: at + 1, labels: [`l${at}`] }));
    expect(held(regions).size).toBe(n);
  });
}
