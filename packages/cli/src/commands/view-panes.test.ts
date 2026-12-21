// compass: variance-authority.reach.crossings
import type { DrawnMap, Table } from '@variance-authority/report/map';
import { attemptsKept, withCaseSections } from '@variance-authority/sense/cases';
import { encodeTestCoverage } from '@variance-authority/sense/coverage';
import { rawRecord } from '@variance-authority/sense/raw-record';
import { describe, expect, it } from 'vitest';
// Sense publishes the readers of attempts and of the case index and not their writers.
import { attemptsSection } from '../../../sense/src/test-selection/__fixtures__/attempts.js';
import { encodeAsSetExecutionIndex } from '../../../sense/src/test-selection/execution-set-format.js';
import { panesOf, viewAddress } from './view-panes.js';
import { openRecord } from './view-record.js';

/** The record as the page reads it: the tabs it offers, the rows they hold, and what an address opens. */

const COVERAGE = {
  version: 3,
  instrumentation: 'fixture',
  tests: [
    { file: 'src/a.test.ts', duration: 40, complete: true, preconditions: [] },
    { file: 'src/b.test.ts', duration: 900, complete: true, preconditions: [] },
  ],
  modules: [
    {
      file: 'src/world.ts',
      sourceDigest: 'd',
      instrumented: true,
      blocks: [
        { ordinal: 0, kind: 'module' as const, digest: 'm', name: '', path: '', startLine: 1, endLine: 9, source: true, testFiles: ['src/a.test.ts', 'src/b.test.ts'] },
        { ordinal: 1, kind: 'function' as const, digest: 'f', name: 'greet', path: 'greet', startLine: 2, endLine: 4, source: true, testFiles: ['src/b.test.ts'] },
      ],
    },
    {
      file: 'src/split.ts',
      sourceDigest: 's',
      instrumented: true,
      blocks: [
        { ordinal: 0, kind: 'function' as const, digest: 'x', name: 'one', path: 'one', startLine: 1, endLine: 2, source: true, testFiles: ['src/a.test.ts'] },
        { ordinal: 1, kind: 'function' as const, digest: 'y', name: 'two', path: 'two', startLine: 3, endLine: 4, source: true, testFiles: ['src/b.test.ts'] },
      ],
    },
  ],
};

const panes = panesOf(openRecord(rawRecord(encodeTestCoverage(COVERAGE))), 'unit');
const column = (table: Table, name: string): unknown[] => {
  const at = table.columns.find((held) => held.name === name)!;
  return Array.from({ length: table.count }, (_, row) => at.at(row));
};
const tab = (id: string) => panes.tabs.find((held) => held.id === id)!;

describe('the panes of a record', () => {
  it('uses the scoped Map as its home and honours explicit addresses', () => {
    const whole: DrawnMap = { current: true, areas: [], roles: [], packages: [] };
    const scoped: DrawnMap = {
      ...whole,
      scope: { from: 'src/', seeds: 1, startPackages: [], files: 1, unresolved: 0, unowned: 1 },
    };
    expect(viewAddress('', scoped)).toBe('#map');
    expect(viewAddress('#overview', scoped)).toBe('#overview');
    expect(viewAddress('', whole)).toBe('');
  });

  it('offers a tab for each thing the record holds, the overview first and the record last', () => {
    const ids = panes.tabs.map(({ id }) => id);
    expect(ids[0]).toBe('overview');
    expect(ids.at(-1)).toBe('record');
    expect(ids).toEqual(expect.arrayContaining(['files', 'modules', 'regions']));
  });

  it('counts what the record holds in its run metadata', () => {
    const facts = new Map(tab('run-metadata').facts());
    expect(facts.get('suite')).toBe('unit');
    expect(facts.get('test files')).toBe(2);
    expect(facts.get('modules')).toBe(2);
    expect(facts.get('regions')).toBe(4);
  });

  it('gives the size of the recording on disk, and none where the page was not told it', () => {
    const record = openRecord(rawRecord(encodeTestCoverage(COVERAGE)));
    const size = (read: Parameters<typeof panesOf>[2]) => new Map(panesOf(record, 'unit', read).tabs.find(({ id }) => id === 'run-metadata')!.facts()).get('bytes');
    expect([size({ recordSize: 1234 }), size({})]).toEqual([1234, undefined]);
  });

  it('reads every test file with its duration and the regions it entered', () => {
    const [files] = tab('files').tables();
    expect(column(files!, 'test file')).toEqual(['src/a.test.ts', 'src/b.test.ts']);
    expect(column(files!, 'runner duration')).toEqual([40, 900]);
    expect(column(files!, 'file cost')).toEqual([40, 900]);
    expect(column(files!, 'regions entered')).toEqual([2, 3]);
  });

  it('places each started test file on the timeline by its file cost, phases included', () => {
    const began = 1_800_000_000_000;
    const timed = openRecord(rawRecord(encodeTestCoverage({
      ...COVERAGE,
      tests: [
        { ...COVERAGE.tests[0]!, start: began, lane: 0, phases: { collect: 60, cases: 40 } },
        { ...COVERAGE.tests[1]!, duration: 100, start: began + 100, lane: 1 },
      ],
    })));
    const [timeline] = panesOf(timed, 'unit').tabs.find(({ id }) => id === 'timeline')!.tables();
    expect(column(timeline!, 'file cost')).toEqual([100, 100]);
    const bar = timeline!.columns.find(({ name }) => name === 'on the clock')!.bar!;
    expect([0, 1].map((row) => bar(row))).toMatchObject([
      { left: 0, width: 50, parts: [{ name: 'collect', share: 60 }, { name: 'cases', share: 40 }] },
      { left: 50, width: 50, parts: [] },
    ]);
  });

  it('reads what each source file holds and what each test file cost, and leaves a file without regions unread', () => {
    const { coverage } = openRecord(rawRecord(encodeTestCoverage({
      ...COVERAGE,
      tests: [{ ...COVERAGE.tests[0]!, phases: { collect: 60, cases: 40 } }, COVERAGE.tests[1]!],
      modules: [
        { ...COVERAGE.modules[0]!, blocks: [COVERAGE.modules[0]!.blocks[0]!, { ...COVERAGE.modules[0]!.blocks[1]!, testFiles: [] }] },
        { file: 'src/unread.ts', sourceDigest: 'u', instrumented: false, blocks: [] },
      ],
    })));
    expect(coverage!.evidence()).toEqual({
      coverage: [{ path: 'src/unread.ts', weight: undefined }, { path: 'src/world.ts', weight: 2, entered: 1 }],
      cost: [{ path: 'src/a.test.ts', weight: 100, before: 60 }, { path: 'src/b.test.ts', weight: 900, before: undefined }],
    });
  });

  it('counts the test files of a module across all its regions, not its first', () => {
    const [modules] = tab('modules').tables();
    expect(column(modules!, 'module')).toEqual(['src/split.ts', 'src/world.ts']);
    expect(column(modules!, 'test files')).toEqual([2, 2]);
  });

  it('opens a test file and a module by their addresses', () => {
    const test = panes.detail('test', 'src/b.test.ts')!;
    expect(test.title).toBe('src/b.test.ts');
    const entered = test.tables.find(({ id }) => id === 'entered')!;
    expect(column(entered, 'name')).toEqual(['two', '(no name)', 'greet']);
    const module = panes.detail('module', 'src/world.ts')!;
    expect(column(module.tables.find(({ id }) => id === 'into')!, 'test file')).toEqual(['src/a.test.ts', 'src/b.test.ts']);
  });

  it('opens nothing for an address the record does not hold', () => {
    expect(panes.detail('test', 'src/nothing.ts')).toBeUndefined();
    expect(panes.detail('region', '99')).toBeUndefined();
    expect(panes.detail('elsewhere', 'x')).toBeUndefined();
  });
});

describe('the attempts of a record whose run retried a case', () => {
  const CASES = ['one', 'two'];
  const index = encodeAsSetExecutionIndex({ tests: CASES.map((id) => ({ id, file: 'src/a.test.ts', name: `case ${id}`, stopped: false })), modules: [] });
  const opened = (attempts: Uint8Array) => panesOf(openRecord(rawRecord(withCaseSections(encodeTestCoverage(COVERAGE), { index, attempts })), undefined, attemptsKept(attempts, index)), 'unit');

  it('shows every attempt by its case, as the addon writes them', () => {
    const retried = opened(attemptsSection([
      { case: 'two', attempt: 1, ended: 'failed', duration: 12, message: 'late' },
      { case: 'two', attempt: 2, ended: 'passed', duration: 9 },
    ], CASES));
    const table = retried.tabs.find(({ id }) => id === 'cases.attempts')!.tables()[0]!;
    expect(['case', 'attempt', 'ended', 'duration'].map((name) => column(table, name))).toEqual([['two', 'two'], [1, 2], ['failed', 'passed'], [12, 9]]);
    expect(retried.detail('case', 'two')!.tables.find(({ id }) => id === 'cases.attempts-about')!.count).toBe(2);
  });

  it('opens the rest of a record whose attempts the addon says are not kept, and says so', () => {
    const older = opened(Buffer.from('{"version":1,"attempts":[]}'));
    expect(new Map(older.tabs.find(({ id }) => id === 'run-metadata')!.facts()).get('cases.attempts')).toBe('not kept: they do not read against the cases beside them');
    expect(older.tabs.some(({ id }) => id === 'files')).toBe(true);
  });
});
