// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { areaOf, growArea, growCounts, type GrowReading } from './grow-area.js';
import { scopeBreaks } from './grow-layers.js';
import { scopeAnswer } from './grow-scope.js';
import { regionKey } from './region-key.js';
import type { CoveringRegion } from './covering-change.js';
import type { ExecutionTest } from './reverse.js';

const charges: ExecutionTest = { id: 'c', file: 'a/pay.test.ts', name: 'charges' };
const usesFee: ExecutionTest = { id: 'u', file: 'b/use.test.ts', name: 'uses fee' };
const called = (test: ExecutionTest) => ({ ...test, distance: 0 });

const region = (name: string, startLine: number, endLine: number, tests: readonly ExecutionTest[], more: Partial<CoveringRegion> & { readonly path?: string } = {}): CoveringRegion => {
  const { path = 'entry', ...rest } = more;
  return { kind: 'function', name, startLine, endLine, tests: tests.map(called), stopped: [], address: `${name}\0${path}\0${1}`, ...rest };
};

const FILES = ['a/pay.ts', 'a/fee.ts', 'a/pay.test.ts', 'a/area.test.ts', 'a/split.test.ts', 'a/two.test.ts', 'b/use.test.ts', 'b/other.ts', 'c/far.test.ts'];
/** Each file's package: its manifest directory, and the name a reader is shown. */
const packages = new Map(FILES.map((file) => [file, { home: file.split('/')[0]!, name: file.split('/')[0]! }]));
const ask = { packages, limit: 3 };
const reading = (file: string, regions: readonly CoveringRegion[]): GrowReading => ({ changes: [{ file, recorded: true, regions, cases: [] }] });
const entered = (rows: Parameters<typeof scopeAnswer>[0]['rows']) => ({
  rows, total: rows.length, empty: [], unstoried: 0, record: [], recordFiles: 0, unrun: 0, unjudged: 0, judge: [], unrunFiles: 0,
  cases: 1, stopped: [], stoppedCases: 0, grades: { median: 'C', counts: [], scopes: [], below: 0 },
});

describe('the regions an area holds, and what guards each', () => {
  it('folds a part of a function the record says the same of into it, and counts it there once; a nested function stays a row', () => {
    const answer = growArea([reading('a/pay.ts', [
      region('fee', 5, 10, [usesFee]),
      region('fee', 6, 8, [usesFee], { kind: 'branch', path: 'if#0/then' }),
      region('fee/inner', 7, 7, [usesFee]),
      region('fee', 9, 9, [], { kind: 'branch', path: 'if#0/else' }),
    ])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.region, row.kind, row.branches])).toEqual([
      ['fee', 'function', 'foreign-only', 1],
      ['fee/inner', 'function', 'foreign-only', 0],
      ['fee', 'branch', 'unwalked', 0],
    ]);
  });

  it('keeps a part a row when its reach word differs from its function\'s, though both are unwalked', () => {
    // `e2e` records functions alone, and a case of it stopped: `fee` is a hole, while its branch, which only `unit` holds, nobody could have reached.
    const answer = growArea([
      reading('a/pay.ts', [region('fee', 5, 10, []), region('fee', 6, 8, [], { kind: 'branch', path: 'if#0/then' })]),
      reading('a/pay.ts', [region('fee', 5, 10, [], { stopped: [charges] })]),
    ], ask);

    expect(answer.unguarded.map((row) => [row.region, row.kind, row.reach, row.branches])).toEqual([
      ['function', 'unwalked', 'hole', 0],
      ['branch', 'unwalked', undefined, 0],
    ]);
  });

  it('reads a region once across suites, so a case of either suite stands in it', () => {
    const answer = growArea([
      reading('a/pay.ts', [region('pay', 1, 3, [])]),
      reading('a/pay.ts', [region('pay', 1, 3, [charges])]),
    ], ask);

    expect(answer.toRead).toEqual([expect.objectContaining({ name: 'pay', own: 1, tests: ['t1'] })]);
    expect(answer.tests).toEqual([{ ref: 't1', file: 'a/pay.test.ts', name: 'charges' }]);
  });

  it('keeps the fifth-argument package lookup for older folder grades', () => {
    const read = entered([]);
    const scopes = ['a', 'a/src'].map((path) => ({ path, level: 'folder' as const, median: 'C', counts: [] }));
    const answer = scopeAnswer({ ...read, grades: { ...read.grades, scopes } }, undefined, [], new Map(), (path) => path === 'a');
    expect(answer.grades.scopes.map(({ path, level }) => [path, level])).toEqual([['a', 'package'], ['a/src', 'folder']]);
  });

  it('counts only recorded callers of a break, leaving a recorded layer with no reach out', () => {
    const file = 'a/pay.ts';
    const readings = [
      { ...reading(file, [region('pay', 1, 3, [charges], { loaded: true, passengers: [called(usesFee)] })]), suite: 'unit', suiteKind: 'unit' },
      { ...reading(file, [region('pay', 1, 3, [])]), suite: 'e2e', suiteKind: 'e2e' },
    ] as const;
    const key = regionKey({ kind: 'function', name: 'pay', path: 'entry', source: true });
    const step = { file, name: 'pay', path: 'entry', startLine: 1, endLine: 3 };
    const answer = scopeBreaks({
      readings, unread: false, limit: 3,
      breaks: [{ file, region: key, key, operator: 'empty', test: { ...charges, suite: 'unit' }, verdict: 'survived' }],
    }, areaOf(readings, ask).rows, [step]);

    expect(answer.byStep.get(step)).toEqual([
      expect.objectContaining({ state: 'unknown', layers: [
        expect.objectContaining({ kind: 'unit', reachingFiles: 1, noticingFiles: 0, missing: [], complete: false }),
      ] }),
    ]);
  });

  it.each([
    { path: 'elsewhere', kind: 'function', state: 'held' },
    { path: 'first/condition', kind: 'branch', state: 'unknown' },
    { path: 'first/late', kind: 'branch', state: 'unknown', later: true },
  ] as const)('reads a proof of the entered function as $state with another kept break at $path', (scenario) => {
    const { path, kind, state } = scenario;
    const file = 'a/pay.ts';
    const row = { file, name: 'pay', path: 'first', startLine: 1, endLine: 3, grade: 'C', next: 'breaks' as const, missing: [] };
    const read = entered([row]);
    const readings: GrowReading[] = [{
      ...reading(file, [region('pay', 1, 3, [charges], { path: 'first' }), region('pay', 6, 9, [usesFee], { path: 'elsewhere' })]),
      suite: 'unit', suiteKind: 'unit', cut: 'first',
    }];
    if ('later' in scenario) readings.push({
      ...reading(file, [region('pay', 1, 7, [usesFee], { path: 'first' }), region('pay', 4, 6, [usesFee], { kind: 'branch', path })]),
      suite: 'e2e', suiteKind: 'e2e', cut: 'later', toFrame: new Map([[file, [{ oldStart: 3, oldCount: 4, newStart: 2, newCount: 0 }]]]),
    });
    const first = regionKey({ kind: 'function', name: 'pay', path: 'first', source: true });
    const other = regionKey({ kind, name: 'pay', path, source: true });
    const answer = scopeAnswer(read, areaOf(readings, ask), [], new Map(), () => false, {
      readings, unread: false, limit: 3,
      breaks: [
        { file, region: first, key: first, operator: 'bumped', change: { start: 1, end: 2, text: '1 → 2' }, test: { ...charges, suite: 'unit' }, verdict: 'proven' },
        { file, region: other, key: other, operator: 'empty', test: { ...(kind === 'branch' && !('later' in scenario) ? charges : usesFee), suite: 'later' in scenario ? 'e2e' : 'unit' }, verdict: 'survived' },
      ],
    });
    expect(answer.functions[0]?.breaks?.[0]?.layers[0]?.proven).toEqual([{ ...charges, suite: 'unit' }]);
    expect(answer.functions[0]?.step?.state).toBe(state);
    expect(answer.steps?.[state]).toBe(1);
  });

  it('leaves a step unknown when two recorded functions could own an asked branch', () => {
    const file = 'a/pay.ts';
    const readings = [{
      ...reading(file, [
        region('pay', 1, 7, [charges], { path: 'first' }),
        region('pay', 2, 6, [charges], { path: 'second' }),
        region('pay', 3, 4, [charges], { kind: 'branch', path: 'condition' }),
      ]),
      suite: 'unit', suiteKind: 'unit' as const,
    }];
    const first = { file, name: 'pay', path: 'first', startLine: 1, endLine: 7, grade: 'C', next: 'breaks' as const, missing: [] };
    const second = { ...first, path: 'second', startLine: 2, endLine: 6 };
    const key = regionKey({ kind: 'function', name: 'pay', path: 'first', source: true });
    const branch = regionKey({ kind: 'branch', name: 'pay', path: 'condition', source: true });
    const test = { ...charges, suite: 'unit' };
    const answer = scopeAnswer(entered([first, second]), areaOf(readings, ask), [], new Map(), () => false, {
      readings, unread: false, limit: 3,
      breaks: [
        { file, region: key, key, operator: 'bumped', change: { start: 1, end: 2, text: '1 → 2' }, test, verdict: 'proven' },
        { file, region: branch, key: branch, operator: 'empty', test, verdict: 'survived' },
      ],
    });
    expect(answer.functions[0]?.breaks?.[0]?.layers[0]?.proven).toEqual([test]);
    expect(answer.steps).toEqual({ held: 0, gap: 0, unknown: 2 });
  });

  it('leaves a step unknown when its branch is placed but its same-line function entry is ambiguous', () => {
    const file = 'a/pay.ts';
    const readings = [{
      ...reading(file, [
        region('pay', 1, 3, [charges]),
        region('pay', 1, 3, [charges], { address: 'pay\0entry\0' + '2' }),
        region('pay', 2, 2, [charges], { kind: 'branch', path: 'condition' }),
      ]),
      suite: 'unit', suiteKind: 'unit' as const,
    }];
    // The scope combines same-name callbacks with the same lines; their recorded entries still have separate addresses.
    const fn = { file, name: 'pay', path: 'entry', startLine: 1, endLine: 3, grade: 'C', next: 'breaks' as const, missing: [] };
    const key = regionKey({ kind: 'branch', name: 'pay', path: 'condition', source: true });
    const test = { ...charges, suite: 'unit' };
    const answer = scopeAnswer(entered([fn]), areaOf(readings, ask), [], new Map(), () => false, {
      readings, unread: false, limit: 3,
      breaks: [{ file, region: key, key, operator: 'swapped', change: { start: 1, end: 2, text: '< → >' }, test, verdict: 'proven' }],
    });
    expect(answer.functions[0]?.breaks?.[0]?.layers[0]?.proven).toEqual([test]);
    expect(answer.steps).toEqual({ held: 0, gap: 0, unknown: 1 });
  });

  it('excludes a case that only loaded a function from the candidates for a gap in its branch', () => {
    const file = 'a/pay.ts';
    const readings = [{
      ...reading(file, [
        region('pay', 1, 3, [charges], { passengers: [called(usesFee)] }),
        region('pay', 2, 2, [charges], { kind: 'branch', path: 'condition' }),
      ]),
      suite: 'unit', suiteKind: 'unit' as const,
    }];
    const fn = { file, name: 'pay', path: 'entry', startLine: 1, endLine: 3, grade: 'C', next: 'breaks' as const, missing: [] };
    const key = regionKey({ kind: 'branch', name: 'pay', path: 'condition', source: true });
    const answer = scopeAnswer(entered([fn]), areaOf(readings, ask), [], new Map(), () => false, {
      readings, unread: false, limit: 3,
      breaks: [{ file, region: key, key, operator: 'empty', test: { ...charges, suite: 'unit' }, verdict: 'survived' }],
    });
    expect(answer.functions[0]?.step).toEqual({ state: 'gap', candidates: [{ suite: 'unit', file: charges.file }] });
  });

  it('keeps older break details in a folder and leaves an unpaired break unplaced in a journey', () => {
    const file = 'a/pay.ts';
    const readings = [
      { ...reading(file, [region('pay', 1, 7, [charges])]), suite: 'unit', suiteKind: 'unit' as const, cut: 'first' },
      {
        ...reading(file, [region('pay', 1, 7, [usesFee]), region('pay', 4, 4, [usesFee], { kind: 'branch', path: 'condition' })]),
        suite: 'e2e', suiteKind: 'e2e' as const, cut: 'later',
        toFrame: new Map([[file, [{ oldStart: 4, oldCount: 1, newStart: 4, newCount: 1 }]]]),
      },
    ];
    const fn = { file, name: 'pay', path: 'entry', startLine: 1, endLine: 7, grade: 'C', next: 'breaks' as const, missing: [] };
    const key = regionKey({ kind: 'branch', name: 'pay', path: 'condition', source: true });
    const read = entered([fn]);
    const now = areaOf(readings, ask);
    const evidence = {
      readings, unread: false, limit: 3,
      breaks: [{ file, region: key, key, operator: 'empty', test: { ...usesFee, suite: 'e2e' }, verdict: 'survived' as const }],
    };
    const { cases: _, ...folder } = read;
    expect(scopeAnswer(folder, now, [], new Map(), () => false, evidence).functions[0]?.breaks)
      .toEqual([expect.objectContaining({ operator: 'empty', lines: [4, 4] })]);
    expect(scopeAnswer(read, now, [], new Map(), () => false, evidence).functions[0]).toMatchObject({ step: { state: 'unknown' } });
    expect(scopeAnswer(read, now, [], new Map(), () => false, evidence).functions[0]).not.toHaveProperty('breaks');
  });

  it('joins a region by its address, not its order among same-named ones', () => {
    const answer = growArea([
      reading('a/pay.ts', [region('pay', 1, 3, [charges], { path: 'one' }), region('pay', 5, 7, [], { path: 'two', address: 'pay\0two\0' + '1' })]),
      reading('a/pay.ts', [region('pay', 5, 7, [], { path: 'two', address: 'pay\0two\0' + '1' })]),
    ], ask);

    expect(answer.toRead.map((row) => row.startLine)).toEqual([1]);
    expect(answer.unguarded.map((row) => row.startLine)).toEqual([5]);
  });

  it('ranks a hole in a touched package above one in another package that more traffic reaches', () => {
    const answer = growArea([
      reading('a/pay.ts', [region('pay', 1, 3, [])]),
      reading('b/other.ts', [region('other', 1, 9, [charges, { ...charges, id: 'd', file: 'a/two.test.ts' }]),
        region('other', 2, 2, [], { kind: 'branch', path: 'if#0/then' })]),
    ], { ...ask, functions: ['pay'] });

    expect(answer.unguarded.map((row) => row.name)).toEqual(['pay', 'other', 'other']);
  });

  it('files a hole with the regions no case ran, keeping the word that a case stopped there', () => {
    const answer = growArea([reading('a/pay.ts', [
      region('lost', 1, 3, [], { stopped: undefined }),
      region('pay', 5, 7, [], { stopped: [charges] }),
    ])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.kind, row.reach])).toEqual([['pay', 'unwalked', 'hole'], ['lost', 'unknown', 'unknown']]);
  });

  it('says a region only foreign cases entered unknown while an own case ran it in a text an edit wrote over', () => {
    const answer = growArea([reading('a/pay.ts', [region('fee', 1, 3, [usesFee], { overwritten: [charges] })])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.kind, row.reach, row.foreign])).toEqual([['fee', 'unknown', 'overwritten', { files: 1, cases: 1 }]]);
  });

  it('keeps a region only foreign cases entered foreign-only when the own case that could have reached it stopped before it', () => {
    const answer = growArea([reading('a/pay.ts', [region('fee', 1, 3, [usesFee], { stopped: [charges] })])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.kind, row.reach])).toEqual([['fee', 'foreign-only', undefined]]);
  });

  it('keeps a region foreign-only when only a foreign case ran it in a text an edit wrote over', () => {
    const other: ExecutionTest = { id: 'o', file: 'b/use.test.ts', name: 'other' };
    const answer = growArea([reading('a/pay.ts', [region('fee', 1, 3, [usesFee], { overwritten: [other] })])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.kind])).toEqual([['fee', 'foreign-only']]);
  });

  it('cites the cases that took a touched folded part first within the limit, though nearer ones ran its function', () => {
    const far = { id: 'f', file: 'a/area.test.ts', name: 'far', distance: 3 };
    const near = { id: 't', file: 'a/two.test.ts', name: 'near', distance: 0 };
    const split = { id: 's', file: 'a/split.test.ts', name: 'split', distance: 0 };
    const regions = [
      region('pay', 1, 10, [], { tests: [near, split, far] }),
      region('pay', 4, 5, [], { kind: 'branch', path: 'if#0/then', tests: [far] }),
    ];
    const answer = growArea([{ ...reading('a/pay.ts', regions), touched: new Map([['a/pay.ts', [{ start: 4, end: 4 }]]]) }], { ...ask, limit: 1 });

    expect(answer.toRead.map((row) => [row.name, row.branches, row.own])).toEqual([['pay', 1, 3]]);
    expect(answer.tests).toEqual([{ ref: 't1', file: 'a/area.test.ts', name: 'far' }]);
  });

  it('cites the nearest own cases first, then by file and name', () => {
    const far = { id: 'f', file: 'a/area.test.ts', name: 'far', distance: 3 };
    const near = { id: 't', file: 'a/two.test.ts', name: 'near', distance: 0 };
    const answer = growArea([reading('a/pay.ts', [region('pay', 1, 3, [], { tests: [far, near] })])], { ...ask, limit: 1 });

    expect(answer.tests).toEqual([{ ref: 't1', file: 'a/two.test.ts', name: 'near' }]);
  });

  it('ranks a region whose reach the record cannot say after every known hole, and says so', () => {
    const answer = growArea([reading('a/pay.ts', [
      region('lost', 1, 3, [], { stopped: undefined }),
      region('pay', 5, 7, []),
    ])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.kind])).toEqual([['pay', 'unwalked'], ['lost', 'unknown']]);
  });

  it('touches a nested function by a line in it alone: not the function around it, nor a sibling nested beside it', () => {
    const regions = [region('f', 1, 12, [charges]), region('f/g', 3, 5, []), region('f/h', 7, 9, []), region('f', 10, 11, [charges], { kind: 'branch', path: 'if#0/then' })];
    const at = (line: number) => growArea([{ ...reading('a/pay.ts', regions), touched: new Map([['a/pay.ts', [{ start: line, end: line }]]]) }], ask);
    const roles = (answer: ReturnType<typeof at>) => [...answer.unguarded, ...answer.toRead].map((row) => [row.name, row.region, row.role]);

    expect(roles(at(4))).toEqual([['f/g', 'function', 'touched'], ['f/h', 'function', 'area'], ['f', 'function', 'area']]);
    expect(roles(at(2))).toEqual([['f/g', 'function', 'area'], ['f/h', 'function', 'area'], ['f', 'function', 'touched']]);
  });

  it('keeps a nested function its own row, so a change in it never makes the function around it touched', () => {
    const regions = [region('f', 1, 12, [charges]), region('f/g', 3, 5, [charges])];
    const answer = growArea([{ ...reading('a/pay.ts', regions), touched: new Map([['a/pay.ts', [{ start: 4, end: 4 }]]]) }], ask);

    expect(answer.toRead.map((row) => [row.name, row.role])).toEqual([['f/g', 'touched'], ['f', 'neighbour']]);
  });

  it('keeps a nested function its own row, so the own tests that reach only it are cited', () => {
    const inner = { id: 'i', file: 'a/two.test.ts', name: 'inner' };
    const answer = growArea([reading('a/pay.ts', [region('f', 1, 12, [charges]), region('f/g', 3, 5, [inner])])], ask);

    expect(answer.toRead.map((row) => [row.name, row.own])).toEqual([['f', 1], ['f/g', 1]]);
    expect(answer.tests.map((test) => test.name)).toEqual(['charges', 'inner']);
  });

  it('spreads a change to every part of the function it touched, as `--function` does', () => {
    const regions = [region('fee', 5, 10, [usesFee]), region('fee', 9, 9, [], { kind: 'branch', path: 'if#0/else' })];
    const bySince = growArea([{ ...reading('a/pay.ts', regions), touched: new Map([['a/pay.ts', [{ start: 6, end: 6 }]]]) }], ask);
    const byName = growArea([reading('a/pay.ts', regions)], { ...ask, functions: ['fee'] });

    expect(bySince.unguarded.map((row) => row.role)).toEqual(['touched', 'touched']);
    expect(byName.unguarded.map((row) => row.role)).toEqual(['touched', 'touched']);
    expect([...bySince.unguarded, ...byName.unguarded].map((row) => row.move)).toEqual(['red', 'red', 'red', 'red']);
  });

  it('touches nothing when no change is named, and licenses a pin on every unguarded region', () => {
    const answer = growArea([reading('a/pay.ts', [region('pay', 1, 3, [charges]), region('fee', 5, 10, [usesFee]), region('refund', 12, 14, [])])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.role, row.move])).toEqual([['fee', 'area', 'pin'], ['refund', 'area', 'pin']]);
    expect(answer.toRead.map((row) => [row.name, row.role])).toEqual([['pay', 'area']]);
  });

  it('keeps a --since whose diff missed the file a named change, so its unguarded regions move none', () => {
    const answer = growArea([{ ...reading('a/pay.ts', [region('pay', 1, 3, [charges]), region('fee', 5, 10, [usesFee]), region('refund', 12, 14, [])]), touched: new Map() }], ask);

    expect(answer.unguarded.map((row) => [row.name, row.role, row.move])).toEqual([['fee', 'area', 'none'], ['refund', 'area', 'none']]);
  });

  it('gives an unguarded region whose effect no test can see the move `expose`, keeps it in the one ranked list, and counts it apart', () => {
    const effects = new Map([['a/pay.ts', [
      { address: 'fee\0entry\0' + '1', returns: true, writes: false, clock: false, random: false, fetch: false },
      { address: 'refund\0entry\0' + '1', returns: false, writes: true, clock: true, random: false, fetch: false },
    ]]]);
    const answer = growArea([reading('a/pay.ts', [region('fee', 5, 10, [usesFee]), region('refund', 12, 14, [])])], { ...ask, effects });

    expect(answer.unguarded.map((row) => [row.name, row.move, row.unobserved])).toEqual([
      ['fee', 'pin', undefined],
      ['refund', 'expose', [{ effect: 'module-state', expose: 'return' }, { effect: 'clock', expose: 'argument' }]],
    ]);
    expect(answer).not.toHaveProperty('holes');
    expect(growCounts(answer)).toMatchObject({ regions: 2, holes: 1 });
    expect(answer.effectsUnread).toEqual([]);
  });

  it('says a function region the text read does not hold was not read, rather than that it is no hole', () => {
    const effects = new Map([['a/pay.ts', [{ address: 'fee\0entry\0' + '1', returns: true, writes: false, clock: false, random: false, fetch: false }]]]);
    const answer = growArea([reading('a/pay.ts', [region('fee', 5, 10, [usesFee]), region('refund', 12, 14, [])])], { ...ask, effects });

    expect(answer.unguarded.map((row) => [row.name, row.move])).toEqual([['fee', 'pin'], ['refund', 'pin']]);
    expect(answer.effectsUnread).toEqual([{ file: 'a/pay.ts', reason: 'the text read holds no function `refund` where the record does' }]);
  });

  it('says which asked files\' effects were not read, and offers their regions as tests', () => {
    const answer = growArea([reading('a/pay.ts', [region('refund', 12, 14, [])])], { ...ask, effects: new Map([['a/pay.ts', { unread: 'it does not parse' }]]) });

    expect(answer.unguarded.map((row) => [row.name, row.move])).toEqual([['refund', 'pin']]);
    expect(answer.effectsUnread).toEqual([{ file: 'a/pay.ts', reason: 'it does not parse' }]);
  });

  it('names the functions it was asked for that no region holds', () => {
    const answer = growArea([reading('a/pay.ts', [region('pay', 1, 3, [])])], { ...ask, functions: ['pay', 'nope'] });

    expect(answer.unnamed).toEqual(['nope']);
  });

  it('keeps an id between two readings of the same record', () => {
    const read = () => growArea([reading('a/pay.ts', [region('pay', 1, 3, [])])], ask).unguarded[0]!.id;

    expect(read()).toMatch(/^[0-9a-f]{10}$/u);
    expect(read()).toBe(read());
  });

  it('cites first the test file more of whose cases entered the region, at the same distance', () => {
    const once = { id: 'o', file: 'a/area.test.ts', name: 'once' };
    const several = Array.from({ length: 3 }, (_, at) => ({ id: `s${at}`, file: 'a/two.test.ts', name: `case ${at}` }));
    const answer = growArea([reading('a/pay.ts', [region('pay', 1, 3, [once, ...several])])], ask);

    expect(answer.tests.map((test) => `${test.file} ${test.name}`)).toEqual(['a/two.test.ts case 0', 'a/two.test.ts case 1', 'a/two.test.ts case 2']);
  });

  it('counts every own test of a region to read and cuts the list at the limit', () => {
    const many = Array.from({ length: 5 }, (_, at) => ({ id: `c${at}`, file: 'a/pay.test.ts', name: `case ${at}` }));
    const answer = growArea([reading('a/pay.ts', [region('pay', 1, 3, [...many, usesFee])])], ask);

    expect(answer.toRead).toEqual([expect.objectContaining({ own: 5, tests: ['t1', 't2', 't3'], foreign: { files: 1, cases: 1 } })]);
  });

  it('cites the cases of a neighbour to read after every other row, so a reader that skips neighbours reads no gap', () => {
    const area: ExecutionTest = { id: 'a', file: 'a/area.test.ts', name: 'area' };
    const answer = growArea([reading('a/pay.ts', [
      region('pay', 1, 3, [charges]),
      region('split', 5, 7, [charges, usesFee, { ...usesFee, id: 'v', file: 'a/split.test.ts', name: 'splits' }]),
      region('table', 9, 11, [area]),
    ])], { ...ask, functions: ['pay'] });

    expect(answer.toRead.map((row) => [row.name, row.role, row.tests])).toEqual([['pay', 'touched', ['t1']], ['split', 'neighbour', ['t1', 't3']], ['table', 'area', ['t2']]]);
  });

  it('ranks a hole in a touched package above one across it that more traffic reaches, neither sharing a case with the change', () => {
    const far = (id: string): ExecutionTest => ({ id, file: 'c/far.test.ts', name: id });
    const answer = growArea([
      reading('a/pay.ts', [region('pay', 1, 3, [charges])]),
      reading('a/fee.ts', [region('fee', 1, 3, [])]),
      reading('b/other.ts', [region('other', 1, 9, [far('x'), far('y')])]),
    ], { ...ask, functions: ['pay'] });

    expect(answer.unguarded.map((row) => [row.name, row.role])).toEqual([['fee', 'area'], ['other', 'area']]);
  });

  it('ranks a hole in a touched region\'s module above one in another module of its package that more traffic reaches', () => {
    const answer = growArea([
      reading('a/pay.ts', [region('pay', 1, 3, [charges]), region('total', 5, 9, [])]),
      reading('a/fee.ts', [region('fee', 1, 3, [usesFee, { ...usesFee, id: 'w', file: 'b/two.test.ts', name: 'two' }])]),
    ], { ...ask, functions: ['pay'] });

    expect(answer.unguarded.map((row) => [row.file, row.name, row.role])).toEqual([['a/pay.ts', 'total', 'area'], ['a/fee.ts', 'fee', 'area']]);
  });

  it('ranks, all else equal, the hole more foreign files reach first', () => {
    const far: ExecutionTest = { id: 'f', file: 'c/far.test.ts', name: 'far' };
    const answer = growArea([reading('a/pay.ts', [
      region('one', 1, 3, [usesFee, { ...usesFee, id: 'w', name: 'again' }]),
      region('two', 5, 9, [usesFee, far]),
    ])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.foreign])).toEqual([['two', { files: 2, cases: 2 }], ['one', { files: 1, cases: 2 }]]);
  });

  it('ranks, all else equal, the hole more foreign cases reach first', () => {
    const answer = growArea([reading('a/pay.ts', [
      region('one', 1, 3, [usesFee]),
      region('two', 5, 9, [usesFee, { ...usesFee, id: 'w', name: 'again' }]),
    ])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.foreign])).toEqual([['two', { files: 1, cases: 2 }], ['one', { files: 1, cases: 1 }]]);
  });

  it('ranks, all else equal, the hole with more parts folded into it first', () => {
    const answer = growArea([reading('a/pay.ts', [
      region('one', 1, 3, []),
      region('two', 5, 9, []),
      region('two', 6, 7, [], { kind: 'branch', path: 'if#0/then' }),
    ])], ask);

    expect(answer.unguarded.map((row) => [row.name, row.branches])).toEqual([['two', 1], ['one', 0]]);
  });

  it('orders holes equal on every key by their file in code-unit order, whatever order the readings came in', () => {
    const answer = growArea([reading('a/a.ts', [region('lower', 1, 3, [])]), reading('a/B.ts', [region('upper', 1, 3, [])])], ask);

    expect(answer.unguarded.map((row) => row.file)).toEqual(['a/B.ts', 'a/a.ts']);
  });

  it('ranks a touched hole above a neighbour of its package that more traffic reaches', () => {
    const answer = growArea([reading('a/pay.ts', [
      region('pay', 1, 3, [usesFee]),
      region('pay', 2, 2, [], { kind: 'branch', path: 'if#0/then' }),
      region('fee', 5, 9, [usesFee, { ...usesFee, id: 'w', file: 'b/two.test.ts', name: 'two' }]),
    ])], { ...ask, functions: ['pay'] });

    expect(answer.unguarded.map((row) => [row.name, row.role])).toEqual([['pay', 'touched'], ['pay', 'touched'], ['fee', 'neighbour']]);
  });

  it('reads a case as its package by manifest directory, whatever name two manifests share', () => {
    const named = new Map([...packages].map(([file, { home }]) => [file, { home, name: 'same' }]));
    const answer = growArea([reading('a/pay.ts', [region('fee', 5, 10, [usesFee])])], { ...ask, packages: named });

    expect(answer.unguarded.map((row) => [row.kind, row.package])).toEqual([['foreign-only', 'same']]);
  });

  it('touches the module under a change only where a changed line is outside every function in it', () => {
    const regions = [region('', 1, 15, [charges], { kind: 'module', path: 'module' }), region('fee', 5, 10, [charges])];
    const at = (line: number) => growArea([{ ...reading('a/pay.ts', regions), touched: new Map([['a/pay.ts', [{ start: line, end: line }]]]) }], ask);

    expect(at(6).toRead.map((row) => [row.region, row.role])).toEqual([['function', 'touched'], ['module', 'neighbour']]);
    expect(at(12).toRead.map((row) => [row.region, row.role])).toEqual([['module', 'touched'], ['function', 'neighbour']]);
  });

  it('joins only regions the reader gave an address', () => {
    expect(() => growArea([reading('a/pay.ts', [{ ...region('pay', 1, 3, []), address: undefined }])], ask)).toThrow(/address/u);
  });
});
