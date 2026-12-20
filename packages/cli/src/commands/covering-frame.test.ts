// compass: variance-authority.reach
import type { SourceTestRange } from '@variance-authority/sense/test-selection';
import { expect, it } from 'vitest';
import { placeRanges } from './covering-frame.js';

it('calls a case the only one to run a range, unless a comment leaves code of the range out of the recording', () => {
  const range = (startLine: number, endLine: number): SourceTestRange => ({
    kind: 'function', name: 'scan', startLine, endLine, stopped: [],
    tests: [{ id: 'counts', file: 'test/scan.test.ts', name: 'counts', distance: 0 }],
  });
  const states = placeRanges([range(1, 4), range(5, 9), range(10, 12)], undefined, [[4, 5]]).map((placed) => placed.state);

  expect(states).toEqual(['walked', 'walked', 'alone']);
});
