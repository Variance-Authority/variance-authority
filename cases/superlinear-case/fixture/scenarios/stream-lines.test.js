import { expect, test } from 'vitest';
import { firstField, padded } from '../ours/stream-lines.js';
// One record after n reads of padding; past 120 the cap of 1 MiB ends the scan before the record.
for (const n of [15, 30, 60, 120]) {
  test(`n ${n}`, async () => expect(await firstField(padded(n, { cwd: '/work' }), 'cwd')).toBe('/work'));
}
