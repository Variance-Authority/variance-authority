// compass: variance-authority.reach
import { coveringTestsInFile, type ExecutionBlock } from '@variance-authority/sense/execution';
import { sourceCut } from '@variance-authority/sense/coverage';
import { placeAcross, type Placement } from '@variance-authority/sense/change';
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

it('leaves a function the only one its case ran when git joins its edit to one beside code a comment leaves out', () => {
  const FILE = 'src/scan.ts';
  const recorded = `export let scan: ((price: number) => number) | undefined;
if (globalThis.window) {
  /* variance-disable -- measured in the browser */
  scan = (price) => price * 2;
  /* variance-enable */
}
export function round(price: number): number {
  return Math.round(price);
}
`;
  const held = recorded.replace('}\nexport function round(price: number)', '} // here\nexport function round(price: number, step = 1)');
  const blocks = sourceCut(recorded, FILE, 'presence')!.rows.map(({ kind, name, path, source, startLine, endLine }): ExecutionBlock =>
    ({ kind, name, path, source, startLine: startLine!, endLine: endLine!, crossings: kind === 'function' ? [{ test: 1, distance: 0 }] : kind === 'branch' && source ? [{ test: 0, distance: 0 }] : [] }));
  const tests = [0, 1].map((at) => ({ id: `t${at}`, file: 'test/scan.test.ts', name: `t${at}`, stopped: false }));
  const index = { tests, modules: [{ file: FILE, blocks }] };
  const placement: Placement = {
    frame: 'mapped', recorded, edit: { held, hunks: [{ oldStart: 6, oldCount: 2, newStart: 6, newCount: 2 }] },
    place: placeAcross(recorded, held),
    recordedLine: (line) => (line === 6 || line === 7 ? undefined : line),
    unplacedLines: () => [6, 7],
  };
  const { ranges } = placedRanges(index, FILE, {}, coveringTestsInFile(index, FILE), placement, [[4, 4]]);

  const round = ranges.filter(({ tests: ran }) => ran.some(({ name }) => name === 't1'));
  expect(round[0]?.startLine).toBe(7);
  expect(new Set(round.map(({ state }) => state))).toEqual(new Set(['alone']));
  expect(ranges.find(({ startLine, endLine }) => startLine <= 4 && 4 <= endLine)?.state).toBe('walked');
});
