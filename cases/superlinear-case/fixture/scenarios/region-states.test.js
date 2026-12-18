import { expect, test } from 'vitest';
import { regionStates } from '../ours/region-states.js';
// n sibling regions, in reverse order.
for (const n of [10, 20, 40, 80]) test(`n ${n}`, () => expect(regionStates(Array.from({ length: n }, (_, at) => ({ start: 2 * (n - at), end: 2 * (n - at) + 1 })))).toHaveLength(n));
