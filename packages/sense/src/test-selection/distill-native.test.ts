import { afterEach, describe, expect, it, vi } from 'vitest';
import { relationsOf, type Relation } from '@variance-authority/core/relate';
import { recordOfCases, withCaseSections } from './case-record.js';
import { encodeExecutionIndex } from './execution-format.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';
import { decodeTestCoverage, encodeTestCoverage, type CoverageModule, type TestCoverage } from './format.js';
import { RecordWithoutCoverage } from './format-validation.js';
import { readDistillRecords } from './distill-native.js';
import type { ExecutionIndex } from './reverse.js';

const FILE = 'test/a.test.ts';

const COVERAGE: TestCoverage = {
  version: 3,
  instrumentation: 'fixture-instrumentation',
  tests: [{ file: FILE, complete: true, preconditions: [] }],
  modules: ['src/used.ts', 'src/unused.ts'].map((file) => ({
    file, sourceDigest: file, instrumented: true,
    blocks: [
      { ordinal: 0, kind: 'module', digest: `${file}#root`, name: '', path: '', source: true, testFiles: [FILE], loadedBy: [FILE], startLine: 1, endLine: 10 },
      { ordinal: 1, kind: 'function', owner: 0, digest: `${file}#run`, name: 'run', path: 'run', source: true, testFiles: [FILE], startLine: 2, endLine: 2 },
    ],
  })),
};

const index = (distance: number, stopped = false): ExecutionIndex => ({
  tests: [{ id: `${FILE} > one`, file: FILE, name: 'one', stopped: false }, { id: `${FILE} > two`, file: FILE, name: 'two', stopped: false }, { id: `${FILE} > three`, file: FILE, name: 'three', stopped }],
  modules: [
    { file: 'src/used.ts', blocks: [{ kind: 'function', name: 'run', path: 'run', startLine: 2, endLine: 2, source: true, crossings: [{ test: 0, distance }, { test: 1, distance: 0 }] }] },
    { file: 'src/unused.ts', blocks: [{ kind: 'function', name: 'run', path: 'run', startLine: 2, endLine: 2, source: true, crossings: [{ test: 2, distance, loaded: true }] }] },
  ],
});

describe('readDistillRecords', () => {
  it('reads which modules no case of the file entered, and how many cases it holds', () => {
    const near = readDistillRecords([withCaseSections(encodeTestCoverage(COVERAGE), { index: encodeAsSetExecutionIndex(index(0)) })]).file(FILE);

    expect(near.names[near.module[0]!]).toBe('src/unused.ts');
    expect([near.cases, near.unsettled]).toEqual([3, 0]);
  });

  it('counts a case the index holds as stopped as unsettled', () => {
    const sets = readDistillRecords([withCaseSections(encodeTestCoverage(COVERAGE), { index: encodeAsSetExecutionIndex(index(0, true)) })]).file(FILE);

    expect([sets.cases, sets.unsettled]).toEqual([3, 1]);
  });

  it('charges no import for a module the test file\'s own setup file loads too', () => {
    const edge = (from: string, to: string): Relation => ({ from: { kind: 'file', name: from }, to: { kind: 'file', name: to }, kind: 'imports' });
    const relations = relationsOf({ relations: [edge(FILE, 'src/used.ts'), edge('src/used.ts', 'src/unused.ts'), edge('test/setup.ts', 'src/unused.ts'), edge('vitest.config.mts', 'src/unused.ts')] });
    const cause = (preconditions: TestCoverage['tests'][number]['preconditions']) => {
      const record = withCaseSections(encodeTestCoverage({ ...COVERAGE, tests: [{ file: FILE, complete: true, preconditions }] }), { index: encodeAsSetExecutionIndex(index(0)) });
      const { names, kind, importer } = readDistillRecords([record]).file(FILE, relations);
      return [kind[0], names[importer[0]!]];
    };

    expect(cause([])).toEqual([1, 'src/used.ts']);
    expect(cause([{ name: 'test/setup.ts', digest: 'setup' }])[0]).toBe(2);
    // The runner reads its config before any test file runs, and loads none of it beside one.
    expect(cause([{ name: 'vitest.config.mts', digest: 'config' }])).toEqual([1, 'src/used.ts']);
  });

  it('names no import for a setup file nothing imports, and names the setup file\'s own import for what that brings', () => {
    const setup = 'src/unused.ts';
    const edge = (from: string, to: string): Relation => ({ from: { kind: 'file', name: from }, to: { kind: 'file', name: to }, kind: 'imports' });
    const cause = (preconditions: readonly string[], relations: readonly Relation[]) => {
      const tests = [{ file: FILE, complete: true, preconditions: preconditions.map((name) => ({ name, digest: name })) }];
      const record = withCaseSections(encodeTestCoverage({ ...COVERAGE, tests }), { index: encodeAsSetExecutionIndex(index(0)) });
      const { names, kind, importer } = readDistillRecords([record]).file(FILE, relationsOf({ relations: [...relations] }));
      return kind[0] === 1 ? names[importer[0]!] : kind[0];
    };

    // The module the record holds is the setup file itself: the test file does not import it.
    expect(cause([setup], [])).toBe(3);
    expect(cause([setup], [edge(FILE, setup)])).toBe(FILE);
    expect(cause(['test/setup.ts'], [edge('test/setup.ts', setup)])).toBe('test/setup.ts');
  });

  it('distills a row-spelled record the same as its set-spelled conversion, reading no depth', () => {
    const recorded = (spelled: Uint8Array) => readDistillRecords([withCaseSections(encodeTestCoverage(COVERAGE), { index: spelled })]);
    const [rows, sets] = [recorded(encodeExecutionIndex(index(1))), recorded(encodeAsSetExecutionIndex(index(0)))];

    expect(rows.file(FILE)).toEqual(sets.file(FILE));
    expect(rows.scope(undefined)).toEqual(sets.scope(undefined));
    expect(rows.places(FILE, 'src/used.ts', [2])).toEqual(sets.places(FILE, 'src/used.ts', [2]));
    expect(rows.cases(FILE)).toEqual(sets.cases(FILE));
  });

  it('places an importer\'s lines in its regions, read against the file\'s cases, and a run at load as a flag that names no case', () => {
    const sets = readDistillRecords([withCaseSections(encodeTestCoverage(COVERAGE), { index: encodeAsSetExecutionIndex(index(0)) })]);
    const region = { name: 'run', path: 'run', startLine: 2 };

    expect(sets.places(FILE, 'src/used.ts', [7, 2])).toEqual({ regions: [{ ...region, ran: true, called: expect.any(Uint32Array), loaded: false }], on: [[], [0]] });
    expect(sets.places(FILE, 'src/used.ts', [2]).regions[0]!.called).toHaveLength(1);
    expect(sets.places(FILE, 'src/unused.ts', [2])).toEqual({ regions: [{ ...region, ran: false, called: new Uint32Array(), loaded: true }], on: [[0]] });
    expect(sets.places(FILE, 'src/absent.ts', [2])).toEqual({ regions: [], on: [[]] });
    expect(sets.places('test/absent.test.ts', 'src/used.ts', [2])).toEqual({ regions: [], on: [[]] });
    expect(sets.cases(FILE).map(({ name }) => name)).toEqual(['one', 'two', 'three']);
    expect(sets.cases('test/absent.test.ts')).toEqual([]);
  });

  it('places a line in the narrowest regions holding it, every one of a span two share', () => {
    const block = (name: string, startLine: number, endLine: number) => ({ kind: 'function', name, path: 'entry', startLine, endLine, source: true, crossings: [] });
    const ledger: ExecutionIndex = {
      ...index(0),
      modules: [{ file: 'src/used.ts', blocks: [
        { ...block('', 1, 40), kind: 'module' }, block('first', 11, 17), block('first/find.arg0', 13, 13), block('twin', 11, 17), { ...block('generated', 20, 22), source: false },
      ] }],
    };
    const { regions, on } = readDistillRecords([withCaseSections(encodeTestCoverage(COVERAGE), { index: encodeAsSetExecutionIndex(ledger) })])
      .places(FILE, 'src/used.ts', [15, 13, 21, 30, 41]);

    // Only the module holds line 30, and line 21 a region with no source of its own.
    expect(on.map((places) => places.map((at) => regions[at]!.name))).toEqual([['first', 'twin'], ['first/find.arg0'], [], [], []]);
  });

  it('refuses a record that holds cases and no coverage rows as reading its coverage would', () => {
    expect(() => readDistillRecords([recordOfCases({ index: encodeAsSetExecutionIndex(index(0)) })])).toThrow(RecordWithoutCoverage);
  });

  it('reads a module the case index lists twice by its last row, whichever question reaches it first', () => {
    const twice: ExecutionIndex = { ...index(0), modules: [...index(0).modules, { ...index(0).modules[0]!, blocks: [{ ...index(0).modules[0]!.blocks[0]!, crossings: [] }] }] };
    const recorded = () => readDistillRecords([withCaseSections(encodeTestCoverage(COVERAGE), { index: encodeAsSetExecutionIndex(twice) })]);
    const alone = recorded().file(FILE);
    const afterScope = recorded();
    afterScope.scope(undefined);
    const entered = (found: typeof alone) => Array.from(found.module, (module, at) => [found.names[module], found.entered[at]]);

    expect(entered(alone)).toEqual(entered(afterScope.file(FILE)));
    expect(entered(alone)).toContainEqual(['src/used.ts', 0]);
  });
});

/** One record of every shape a coverage row reader has to agree on: what each test file loaded, its lines, and whether its row is complete. */
describe('the coverage rows the addon and openTestCoverage read', () => {
  const [A, B] = ['test/a.test.ts', 'test/b.test.ts'];
  const module = (file: string, loadedBy: readonly string[], shape: { instrumented?: boolean; source?: boolean; functions?: boolean; endLine?: number } = {}): CoverageModule => ({
    file, sourceDigest: file, instrumented: shape.instrumented ?? true,
    blocks: shape.instrumented === false ? [] : [
      { ordinal: 0, kind: 'module', digest: `${file}#root`, name: '', path: '', source: true, testFiles: [...loadedBy], loadedBy: [...loadedBy], ...(shape.endLine === undefined ? {} : { startLine: 1, endLine: shape.endLine }) },
      ...(shape.functions === false ? [] : [{ ordinal: 1, kind: 'function' as const, owner: 0, digest: `${file}#run`, name: 'run', path: 'run', source: shape.source ?? true, testFiles: [], startLine: 2, endLine: 2 }]),
    ],
  });
  const coverage: TestCoverage = {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: [{ file: A, complete: true, preconditions: [] }, { file: B, complete: false, preconditions: [] }],
    modules: [
      module('src/both.ts', [A, B], { endLine: 12 }),
      module('src/generated.ts', [A], { source: false, endLine: 30 }),
      module('src/raw.ts', [A], { instrumented: false, endLine: 40 }),
      module('src/top.ts', [A, B], { functions: false, endLine: 50 }),
      module('src/unlined.ts', [B]),
      module('src/b-only.ts', [B, B], { endLine: 7 }),
      module(A, [A], { endLine: 60 }),
    ],
  };
  const cases: ExecutionIndex = {
    tests: [A, B].map((file) => ({ id: `${file} > one`, file, name: 'one', stopped: false })),
    modules: [],
  };
  const bytes = withCaseSections(encodeTestCoverage(coverage), { index: encodeAsSetExecutionIndex(cases) });

  /** The reading `distill` made before the addon: an instrumented module with a source function, by the test files that ran its top level. */
  const oracle = (file: string) => {
    const decoded = decodeTestCoverage(bytes);
    const loaded = decoded.modules.filter((found) =>
      found.file !== file && found.instrumented &&
      found.blocks.some((block) => block.kind === 'function' && block.source) &&
      found.blocks.find((block) => block.kind === 'module')?.loadedBy?.includes(file));
    return {
      loaded: loaded.length,
      lines: loaded.reduce((sum, found) => sum + (found.blocks.find((block) => block.kind === 'module')?.endLine ?? 0), 0),
      complete: decoded.tests.find((test) => test.file === file)!.complete,
    };
  };

  it.each([A, B])('agree on %s', (file) => {
    const found = readDistillRecords([bytes]).file(file);

    expect({ loaded: found.loaded, lines: found.lines, complete: found.withheld !== 2 }).toEqual(oracle(file));
  });

  it('refuse a module whose regions disagree with whether it was instrumented', () => {
    const broken = encodeTestCoverage({ ...coverage, modules: [{ ...module('src/both.ts', [A], { endLine: 12 }), instrumented: false }] });

    expect(() => decodeTestCoverage(broken)).toThrow();
    expect(() => readDistillRecords([withCaseSections(broken, { index: encodeAsSetExecutionIndex(cases) })])).toThrow();
  });
});

describe('without the addon', () => {
  // Cut at the addon: what is under test is the refusal, and the loader's own reasons are `native.test.ts`'s.
  afterEach(() => {
    vi.doUnmock('../addon.js');
    vi.resetModules();
  });

  const absent = async () => {
    vi.resetModules();
    vi.doMock('../addon.js', () => ({ native: () => undefined, nativeRefusal: () => '@variance-authority/sense-linux-x64-gnu is not installed' }));
    return import('./distill-native.js');
  };

  it('refuses to read records, naming why the addon did not load', async () => {
    const { readDistillRecords: read } = await absent();
    expect(() => read([])).toThrow('distill reads its records with the native addon, which is unavailable: @variance-authority/sense-linux-x64-gnu is not installed');
  });

  it('refuses to rank causes, naming why the addon did not load', async () => {
    const { rankDistillCauses: rank } = await absent();
    expect(() => rank([])).toThrow('distill reads its records with the native addon, which is unavailable: @variance-authority/sense-linux-x64-gnu is not installed');
  });
});
