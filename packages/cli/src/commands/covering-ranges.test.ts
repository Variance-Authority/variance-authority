// compass: variance-authority.reach
import { coveringTestsInFile, type ExecutionBlock } from '@variance-authority/sense/execution';
import { expect, it } from 'vitest';
import { placedRanges } from './covering-ranges.js';

it('calls a case the only one to run a range, unless a comment leaves code of the range out of the recording', () => {
  const FILE = 'src/scan.ts';
  const spans = [[1, 4], [5, 9], [10, 12]] as const;
  const blocks = spans.map(([startLine, endLine], test): ExecutionBlock =>
    ({ kind: 'function', name: `scan${test}`, path: '', source: true, startLine, endLine, crossings: [{ test, distance: 0 }] }));
  const tests = spans.map((_, at) => ({ id: `t${at}`, file: 'test/scan.test.ts', name: `t${at}`, stopped: false }));
  const index = { tests, modules: [{ file: FILE, blocks }] };
  const { ranges } = placedRanges(index, FILE, {}, coveringTestsInFile(index, FILE), undefined, [[4, 5]]);

  expect(ranges.map(({ state }) => state)).toEqual(['walked', 'walked', 'alone']);
});
