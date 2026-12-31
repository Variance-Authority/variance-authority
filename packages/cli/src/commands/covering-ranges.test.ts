// compass: variance-authority.reach
import { coveringTestsInFile, type ExecutionBlock } from '@variance-authority/sense/execution';
import { regionAddresses } from '@variance-authority/sense/cases';
import { sourceCut } from '@variance-authority/sense/coverage';
import { placeAcross, type Placement } from '@variance-authority/sense/change';
import { expect, it } from 'vitest';
import { placedRanges } from './covering-ranges.js';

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
    place: placeAcross(recorded, held)!,
    recordedLine: (line) => (line === 6 || line === 7 ? undefined : line),
    unplacedLines: () => [6, 7],
  };
  const { ranges } = placedRanges(index, FILE, {}, coveringTestsInFile(index, FILE), placement);

  const round = ranges.filter(({ tests: ran }) => ran.some(({ name }) => name === 't1'));
  expect(round[0]?.startLine).toBe(7);
  expect(new Set(round.map(({ state }) => state))).toEqual(new Set(['alone']));
  const around = ranges.filter(({ startLine, endLine }) => startLine <= 4 && 4 <= endLine);
  expect(around.flatMap(({ tests: ran }) => ran.map(({ name }) => name))).toEqual(['t0']);
});

it('gives each of two callbacks recorded on one line its own case when an edit parts them', () => {
  const FILE = 'src/pair.ts';
  const recorded = 'export const pair = [useIt(() => { one(); }), useIt(() => { two(); })];\n';
  const held = recorded.replace('), useIt', '),\n  useIt');
  let ran = 0;
  const blocks = sourceCut(recorded, FILE, 'presence')!.rows.map(({ kind, name, path, source, startLine, endLine }): ExecutionBlock =>
    ({ kind, name, path, source, startLine: startLine!, endLine: endLine!, loaded: true, crossings: kind === 'function' ? [{ test: ran++, distance: 0 }] : [] }));
  const index = { tests: ['one', 'two'].map((name) => ({ id: name, file: 'test/pair.test.ts', name, stopped: false })), modules: [{ file: FILE, blocks }] };
  const placement: Placement = {
    frame: 'mapped', recorded, edit: { held, hunks: [{ oldStart: 1, oldCount: 1, newStart: 1, newCount: 2 }] },
    place: placeAcross(recorded, held)!, recordedLine: () => undefined, unplacedLines: () => [1, 2],
  };
  const asked: string[] = [];
  const loadedIn = (address: string): readonly string[] => (asked.push(address), []);

  const { ranges } = placedRanges(index, FILE, { loadedIn }, coveringTestsInFile(index, FILE), placement);

  const on = (line: number): readonly string[] => ranges.filter(({ startLine, endLine }) => startLine <= line && line <= endLine)
    .flatMap(({ tests }) => tests.map(({ name }) => name));
  expect([on(1), on(2)]).toEqual([['one'], ['two']]);
  // Who loaded a region is asked by the address the record holds it at, each its own.
  expect(new Set(asked)).toEqual(new Set(regionAddresses(blocks).map(([address]) => address)));
});
