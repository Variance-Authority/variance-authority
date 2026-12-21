import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CaseLinesBuilder, lineValue } from '../test-selection/case-lines.js';
import { encodeAsSetExecutionIndex } from '../test-selection/execution-set-format.js';
import { writeTestCoverage } from '../test-selection/coverage-snapshot.js';
import { testCoverageFile } from '../test-selection/record-location.js';
import type { ReadRegion } from '../test-selection/readings-bytes.js';
import { recordedStatements, statementsOf } from './explain.js';

const WIRE = { file: 'src/page.ts', name: 'wire', path: 'entry', startLine: 1, endLine: 3 };
const HANDLE = { file: 'src/page.ts', name: 'handle', path: 'entry', startLine: 5, endLine: 8 };
const ERROR = { file: 'src/page.ts', name: 'handle', path: 'if#0/then', startLine: 6, endLine: 6 };
const SETUP = { file: 'src/setup.ts', name: 'setup', path: 'entry', startLine: 1, endLine: 2 };
const LATE = { file: 'src/late.ts', name: 'late', path: 'entry', startLine: 1, endLine: 4 };

type At = typeof WIRE;
const crossed = (region: At, line: number | null, hook = false): ReadRegion =>
  [region.file, region.name, region.path, region.startLine, region.endLine, line === null ? null : lineValue(line, hook)];
const CASE = { file: 'test/page.spec.ts', name: 'clicks' };

describe('statementsOf', () => {
  it('lists each statement in the order the case first reached it, with its time and the regions it was the first to run', () => {
    const explained = statementsOf(
      { ...CASE, duration: 12, times: [{ line: 9, time: 400 }, { line: 4, time: 8000 }, { line: 11, time: 30 }] },
      [crossed(WIRE, 4), crossed(HANDLE, 9), crossed(ERROR, 9)],
    );

    expect(explained).toEqual({
      ...CASE,
      duration: 12,
      timed: true,
      lined: true,
      statements: [
        { line: 9, time: 400, share: 3, regions: [HANDLE, ERROR], declarations: [{ region: HANDLE, arms: 1 }] },
        { line: 4, time: 8000, share: 67, regions: [WIRE], declarations: [{ region: WIRE, arms: 0 }] },
        { line: 11, time: 30, share: 0, regions: [], declarations: [] },
      ],
      hooks: [],
      unlined: [],
      unlinedDeclarations: [],
    });
  });

  it('lists what ran before the first statement first, a hook\'s regions apart, and the regions no line was recorded for', () => {
    const explained = statementsOf(
      { ...CASE, times: [{ line: 4, time: 10 }] },
      [crossed(SETUP, 0), crossed(SETUP, 2, true), crossed(WIRE, 4), crossed(LATE, null)],
    );

    expect(explained).toMatchObject({
      statements: [{ line: 0, regions: [SETUP] }, { line: 4, time: 10, regions: [WIRE] }],
      hooks: [{ line: 2, regions: [SETUP] }],
      unlined: [LATE],
    });
  });

  it('lists an untimed case\'s statements by line, and says it was not timed', () => {
    const explained = statementsOf(CASE, [crossed(HANDLE, 9), crossed(WIRE, 4)]);

    expect(explained).toMatchObject({
      timed: false,
      lined: true,
      statements: [{ line: 4, regions: [WIRE] }, { line: 9, regions: [HANDLE] }],
    });
    expect(explained.statements[0]).not.toHaveProperty('time');
  });

  it('says a case recorded without statement lines has none', () => {
    const explained = statementsOf(CASE, [crossed(WIRE, null), crossed(HANDLE, null)]);

    expect(explained).toMatchObject({ timed: false, lined: false, statements: [], unlined: [WIRE, HANDLE] });
  });

  it('says a timed case that crossed no region has its statement lines', () => {
    const explained = statementsOf({ ...CASE, duration: 2, times: [{ line: 4, time: 1500 }] }, []);

    expect(explained).toMatchObject({ timed: true, lined: true, statements: [{ line: 4, time: 1500, regions: [] }] });
  });

  it('keeps beside a statement\'s time what surrounded it, and nothing where it was not read', () => {
    const times = [{ line: 4, time: 1500, load: 2.5, rss: 300, free: 0, added: 12 }, { line: 5, time: 10 }];
    const [read, unread] = statementsOf({ ...CASE, duration: 2, times }, []).statements;

    expect(read).toEqual({ line: 4, time: 1500, share: 75, load: 2.5, rss: 300, free: 0, added: 12, regions: [], declarations: [] });
    expect(unread).toEqual({ line: 5, time: 10, share: 1, regions: [], declarations: [] });
  });
});

describe('the page paths of a case', () => {
  it('lists each path in the order visited with what ran on it, and apart what ran on none that is known', () => {
    const regions = [crossed(WIRE, null), crossed(HANDLE, null), crossed(SETUP, null)];
    const explained = statementsOf(CASE, regions, {
      paths: ['/', '/b', '/'],
      // In an order of its own: a region is the one the reading names, not the one at its place among the others.
      regions: [{ region: regions[2]!, on: [] }, { region: regions[1]!, on: [1] }, { region: regions[0]!, on: [0, 1] }],
    });

    expect(explained.paths?.map(({ path, regions: ran }) => [path, ran])).toEqual([['/', [WIRE]], ['/b', [HANDLE, WIRE]], ['/', []]]);
    expect(explained.pathless).toEqual({ regions: [SETUP], declarations: [{ region: SETUP, arms: 0 }] });
  });

  it('names no paths where the record keeps none, rather than an empty list', () => {
    expect(statementsOf(CASE, [crossed(WIRE, 4)])).not.toHaveProperty('paths');
  });
});

describe('the endpoints of a case', () => {
  it('lists what the case asked, an empty list where it asked nothing, and no list where the record keeps none', () => {
    const endpoints = [{ method: 'GET', path: '/api/cart', answer: 'mocked' as const }];
    expect(statementsOf({ ...CASE, endpoints }, []).endpoints).toEqual(endpoints);
    expect(statementsOf({ ...CASE, endpoints: [] }, []).endpoints).toEqual([]);
    expect(statementsOf(CASE, [])).not.toHaveProperty('endpoints');
  });
});

describe('declarations', () => {
  it('folds a declaration\'s branches and loops into it, counted, and keeps two declarations of one name in one file two', () => {
    const second = { ...HANDLE, startLine: 20, endLine: 24 };
    const arm = { ...ERROR, startLine: 22, endLine: 22 };

    const [statement] = statementsOf(CASE, [HANDLE, ERROR, WIRE, second, arm, SETUP].map((region) => crossed(region, 4))).statements;

    expect(statement!.declarations).toEqual([
      { region: HANDLE, arms: 1 },
      { region: WIRE, arms: 0 },
      { region: second, arms: 1 },
      { region: SETUP, arms: 0 },
    ]);
  });

  it('draws an arm to the declaration a statement before it ran, so two declarations of one name stay two', () => {
    const second = { ...HANDLE, startLine: 20, endLine: 24 };
    const arm = { ...ERROR, startLine: 22, endLine: 22 };

    const explained = statementsOf(
      { ...CASE, times: [{ line: 4, time: 10 }, { line: 9, time: 10 }] },
      [crossed(HANDLE, 4), crossed(ERROR, 9), crossed(second, 4), crossed(arm, 9)],
    );

    expect(explained.statements[1]!.declarations).toEqual([{ region: HANDLE, arms: 1 }, { region: second, arms: 1 }]);
  });

  it('draws an arm whose declaration did not run by the arm itself, counting the arms after it', () => {
    const other = { ...ERROR, path: 'for#0', startLine: 7, endLine: 7 };

    expect(statementsOf(CASE, [crossed(ERROR, null), crossed(other, null)]).unlinedDeclarations).toEqual([{ region: ERROR, arms: 1 }]);
  });
});

describe('recordedStatements', () => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  /** A checkout whose record holds `clicks` in each of `files`, timed at lines 4 and 9, crossing `wire` from line 4 and `handle` from line 9. */
  async function checkout(files: readonly string[]): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), 'variance-authority-explain-'));
    roots.push(root);
    const tests = files.map((file) => ({ id: `${file} > clicks`, file, name: 'clicks', duration: 2, times: [{ line: 9, time: 300 }, { line: 4, time: 1500 }] }));
    const blocks = [WIRE, HANDLE].map(({ name, path, startLine, endLine }) => ({
      kind: 'function' as const, name, path, startLine, endLine, source: true, crossings: tests.map((_, test) => ({ test, distance: 0 })),
    }));
    const lines = tests.map(() => {
      const builder = new CaseLinesBuilder();
      builder.add(0, 0, lineValue(4, false));
      builder.add(0, 1, lineValue(9, false));
      return builder.finish();
    });
    await writeTestCoverage(testCoverageFile(root), { version: 3, instrumentation: 'fixture', tests: [], modules: [] }, {
      index: encodeAsSetExecutionIndex({ tests, modules: [{ file: 'src/page.ts', blocks }] }, [], { lines }),
    });
    return root;
  }

  it('explains a case of the record by its name, from its newest run', async () => {
    const root = await checkout(['test/page.spec.ts']);

    const [found, ...more] = recordedStatements(root, 'clicks');

    expect(more).toEqual([]);
    expect(found).toMatchObject({
      ...CASE,
      duration: 2,
      record: testCoverageFile(root),
      statements: [{ line: 9, time: 300, share: 15, regions: [HANDLE] }, { line: 4, time: 1500, share: 75, regions: [WIRE] }],
    });
  });

  it('finds a name two files hold in both, and in the one `file` names', async () => {
    const root = await checkout(['a.test.ts', 'b.test.ts']);

    expect(recordedStatements(root, 'clicks').map(({ file }) => file)).toEqual(['a.test.ts', 'b.test.ts']);
    expect(recordedStatements(root, 'clicks', 'b.test.ts').map(({ file }) => file)).toEqual(['b.test.ts']);
    expect(recordedStatements(root, 'missing')).toEqual([]);
  });
});
