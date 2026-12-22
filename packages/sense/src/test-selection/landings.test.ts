import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitRunsIn, commitRunsText } from './commit-runs-text.js';
import { commitRunsAfter, type CommitRuns, type RecordedTests } from './commit-runs.js';
import { caseLeftOut, ranInPart, whatLanded, type Landing } from './landings.js';
import type { Machine } from './machine.js';
import { lastRunsOf, testPlaces } from './test-places.js';

const DAY1 = '2026-01-01T00:00:00.000Z';
const DAY2 = '2026-01-02T00:00:00.000Z';
const DAY3 = '2026-01-03T00:00:00.000Z';

/** The snapshot a run is laid over: these test files at `commit`. */
function snapshot(commit: string, ...files: string[]): RecordedTests {
  return { instrumentation: 'fixture', commit, tests: files.map((file) => ({ file })) };
}

/** A run at `commit` that kept no cases: each file finished unless it is named in `partly`. */
function ran(commit: string, files: readonly string[], partly: readonly string[] = []) {
  return {
    instrumentation: 'fixture',
    commit,
    tests: [...files.map((file) => ({ file, complete: true })), ...partly.map((file) => ({ file, complete: false }))],
    laid: 'none' as const,
  };
}

/** A run at `commit` that kept its cases: each finished file by one case, each file in `partly` by the cases it executed of it. */
function ranCases(commit: string, files: readonly string[], partly: Readonly<Record<string, readonly string[]>>) {
  return {
    ...ran(commit, files, Object.keys(partly)),
    laid: new Map<string, readonly string[]>([...files.map((file) => [file, [`${file} case`]] as const), ...Object.entries(partly)]),
  };
}

/** The record one run at `commit` left at `at`: its one landing finished `files`, over the commit's texts unless `kept` says otherwise. */
function record(commit: string, at: string, files: readonly string[], kept: Pick<Landing, 'installed' | 'texts'> = { texts: {} }): CommitRuns {
  return { commit, latest: at, runs: 1, landings: [{ files, first: at, latest: at, runs: 1, ...kept }] };
}

/** `commitRunsAfter`, landing at `at`. */
function landAt(at: string, ...args: Parameters<typeof commitRunsAfter>): CommitRuns {
  vi.setSystemTime(new Date(at));
  return commitRunsAfter(...args);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('a run observes the test files it finished', () => {
  it('leaves a file a run at another commit ran only in part where it stood, with its time and text', () => {
    // `-t` lists every test file and finishes the one it matched in whole.
    const held = record('P', DAY1, ['a.test.ts', 'b.test.ts']);
    const after = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), held, ran('R', ['a.test.ts'], ['b.test.ts']), {}, { 'src/m.ts': 'dirty' });

    expect(whatLanded(after.landings).files).toEqual(['a.test.ts']);
    expect(after.standing).toEqual([{ commit: 'P', files: ['b.test.ts'], first: DAY1, latest: DAY1, runs: 1, texts: {} }]);
    expect(after.landings).toEqual([
      { files: ['a.test.ts'], partly: ['b.test.ts'], cases: { 'b.test.ts': [] }, first: DAY2, latest: DAY2, runs: 1, installed: {}, texts: { 'src/m.ts': 'dirty' } },
    ]);
  });

  it('observes a file the snapshot did not hold even when it ran in part: every case it has is this run\'s', () => {
    const held = record('P', DAY1, ['a.test.ts']);
    const after = landAt(DAY2, snapshot('P', 'a.test.ts'), held, ran('R', ['a.test.ts'], ['n.test.ts']), undefined, {});

    expect(whatLanded(after.landings).files).toEqual(['a.test.ts', 'n.test.ts']);
    expect(after.landings).toEqual([{ files: ['a.test.ts', 'n.test.ts'], first: DAY2, latest: DAY2, runs: 1, texts: {} }]);
  });

  it('keeps the text of the files a run at the same commit did not finish, and knows no single text for the record', () => {
    const held: CommitRuns = { ...record('P', DAY1, ['a.test.ts', 'b.test.ts'], { installed: {}, texts: {} }), over: 'O' };
    const after = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), held, ran('P', ['b.test.ts'], ['a.test.ts']), {}, { 'src/m.ts': 'dirty' });

    expect(after).toMatchObject({ commit: 'P', over: 'O', latest: DAY2, runs: 2 });
    expect(whatLanded(after.landings)).toEqual({ files: ['a.test.ts', 'b.test.ts'], installed: {} });
    expect(after).not.toHaveProperty('texts');
    expect(after.landings).toEqual([
      { files: ['a.test.ts'], first: DAY1, latest: DAY1, runs: 1, installed: {}, texts: {} },
      { files: ['b.test.ts'], partly: ['a.test.ts'], cases: { 'a.test.ts': [] }, first: DAY2, latest: DAY2, runs: 1, installed: {}, texts: { 'src/m.ts': 'dirty' } },
    ]);
  });

  it('drops a landing every file of which a later run at the commit finished again, and the part runs it finished', () => {
    const first = landAt(DAY1, snapshot('O', 'a.test.ts', 'b.test.ts'), undefined, ran('P', ['a.test.ts', 'b.test.ts']), {}, {});
    const second = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), first, ran('P', ['b.test.ts'], ['a.test.ts']), {}, { 'src/m.ts': 'dirty' });
    const third = landAt(DAY3, snapshot('P', 'a.test.ts', 'b.test.ts'), second, ran('P', ['a.test.ts', 'b.test.ts']), {}, {});

    // The texts are each landing's: the record names none of its own.
    expect(third.landings).toEqual([{ files: ['a.test.ts', 'b.test.ts'], first: DAY3, latest: DAY3, runs: 1, installed: {}, texts: {} }]);
    expect(third).not.toHaveProperty('texts');
  });
});

describe('a run observes the cases it executed', () => {
  it('leaves out the cases no run names, of a file every run at its commit ran only in part', () => {
    const landing = { first: DAY1, latest: DAY1, runs: 1, texts: {} };
    const ran = ranInPart([
      { ...landing, files: [], partly: ['a.test.ts', 'b.test.ts', 'c.test.ts'], cases: { 'a.test.ts': ['fees'], 'c.test.ts': ['pays'] } },
      { ...landing, files: ['c.test.ts'], partly: ['a.test.ts'], cases: { 'a.test.ts': ['refunds'] } },
    ]);
    const left = ['a.test.ts', 'b.test.ts', 'c.test.ts'].flatMap((file) =>
      ['fees', 'refunds', 'pays'].filter((id) => caseLeftOut(ran, { id, file })).map((id) => `${file} ${id}`));

    // One run finished c.test.ts, and the one that ran part of b.test.ts named none of its cases.
    expect(left).toEqual(['a.test.ts pays', 'b.test.ts fees', 'b.test.ts refunds', 'b.test.ts pays']);
  });

  it('runs in part a file the snapshot held that it executed no case of, naming none, which stays where it stood', () => {
    // `-t` matched no case of b.test.ts: the runner collected it, skipped every case, and
    // laid its row, incomplete, with what its load ran.
    const held = record('P', DAY1, ['a.test.ts', 'b.test.ts']);
    const after = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), held, ranCases('R', ['a.test.ts'], { 'b.test.ts': [] }), {}, {});

    expect(after.landings).toEqual([
      { files: ['a.test.ts'], partly: ['b.test.ts'], cases: { 'b.test.ts': [] }, first: DAY2, latest: DAY2, runs: 1, installed: {}, texts: {} },
    ]);
    expect(after.standing).toEqual([{ commit: 'P', files: ['b.test.ts'], first: DAY1, latest: DAY1, runs: 1, texts: {} }]);
    const place = testPlaces({ commit: 'R', runs: after, tests: ['b.test.ts'] }).places.get('b.test.ts')!;
    // Each case it holds is the run's that finished the file; its rows are both runs'.
    expect(lastRunsOf(place, 'b.test.ts', [{ id: 'refunds', name: 'refunds' }]).map(({ runs }) => runs.map((run) => run.first))).toEqual([[DAY1]]);
    expect(lastRunsOf(place, 'b.test.ts', undefined).map(({ runs }) => runs.map((run) => run.first))).toEqual([[DAY1, DAY2]]);
  });

  it('names the cases it executed of each file it ran in part, and they travel with its landing into its stand', () => {
    const held = record('P', DAY1, ['a.test.ts', 'b.test.ts']);
    const two = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), held, ranCases('R', ['a.test.ts'], { 'b.test.ts': ['refunds'] }), {}, {});

    expect(two.landings).toEqual([
      { files: ['a.test.ts'], partly: ['b.test.ts'], cases: { 'b.test.ts': ['refunds'] }, first: DAY2, latest: DAY2, runs: 1, installed: {}, texts: {} },
    ]);
    const three = landAt(DAY3, snapshot('R', 'a.test.ts', 'b.test.ts'), two, ranCases('S', ['a.test.ts'], {}), {}, {});
    expect(three.standing).toContainEqual(
      { commit: 'R', files: [], partly: ['b.test.ts'], cases: { 'b.test.ts': ['refunds'] }, first: DAY2, latest: DAY2, runs: 1, installed: {}, texts: {} },
    );
    const { places } = testPlaces({ commit: 'S', runs: three, tests: ['b.test.ts'] });
    expect(places.get('b.test.ts')?.partly).toEqual([{ commit: 'R', first: DAY2, latest: DAY2, runs: 1, texts: {}, cases: { 'b.test.ts': ['refunds'] } }]);
  });

  it('names no case of a file it ran in part when it kept none, so its cases are the earlier run\'s and its rows are both runs\'', () => {
    // Jest with no case directory, Vitest in a page, a driver that asked for no cases: the
    // coverage row says the file ran in part, and the run laid no case into the index.
    const held = record('P', DAY1, ['a.test.ts', 'b.test.ts']);
    const after = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), held, ran('P', ['a.test.ts'], ['b.test.ts']), {}, {});

    expect(after.landings).toEqual([
      { files: ['b.test.ts'], first: DAY1, latest: DAY1, runs: 1, texts: {} },
      { files: ['a.test.ts'], partly: ['b.test.ts'], cases: { 'b.test.ts': [] }, first: DAY2, latest: DAY2, runs: 1, installed: {}, texts: {} },
    ]);
    const place = testPlaces({ commit: 'P', runs: after, tests: ['b.test.ts'] }).places.get('b.test.ts')!;
    // Each case the index holds of it is the run's that finished it: the later one laid none.
    expect(lastRunsOf(place, 'b.test.ts', [{ id: 'refunds', name: 'refunds' }]).map(({ runs }) => runs.map((run) => run.first))).toEqual([[DAY1]]);
    // Its rows are both runs', so the file is said by both.
    expect(lastRunsOf(place, 'b.test.ts', undefined).map(({ runs }) => runs.map((run) => run.first))).toEqual([[DAY1, DAY2]]);
  });
});

describe('each run is its own landing', () => {
  it('moves each landing at a commit into its own stand, with its own time and texts, when a run at another commit lands', () => {
    const one = landAt(DAY1, snapshot('O', 'a.test.ts', 'b.test.ts', 'c.test.ts'), undefined, ran('P', ['a.test.ts', 'b.test.ts', 'c.test.ts']), {}, { 'src/m.ts': 'one' });
    const two = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts', 'c.test.ts'), one, ran('P', ['b.test.ts']), {}, { 'src/m.ts': 'two' });
    const three = landAt(DAY3, snapshot('P', 'a.test.ts', 'b.test.ts', 'c.test.ts'), two, ran('R', ['c.test.ts']), {}, {});

    expect(three.standing).toEqual([
      { commit: 'P', files: ['a.test.ts'], first: DAY1, latest: DAY1, runs: 1, installed: {}, texts: { 'src/m.ts': 'one' } },
      { commit: 'P', files: ['b.test.ts'], first: DAY2, latest: DAY2, runs: 1, installed: {}, texts: { 'src/m.ts': 'two' } },
    ]);
  });

  it('places each test file by the run that last finished it, and names the later runs that ran it in part', () => {
    const one = landAt(DAY1, snapshot('O', 'a.test.ts', 'b.test.ts'), undefined, ran('P', ['a.test.ts', 'b.test.ts']), {}, { 'src/m.ts': 'one' });
    const two = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), one, ran('P', ['b.test.ts'], ['a.test.ts']), {}, { 'src/m.ts': 'two' });
    const { places } = testPlaces({ commit: 'P', runs: two, tests: ['a.test.ts', 'b.test.ts'] });

    expect(places.get('a.test.ts')).toEqual({
      commit: 'P', first: DAY1, latest: DAY1, runs: 1, texts: { 'src/m.ts': 'one' },
      partly: [{ commit: 'P', first: DAY2, latest: DAY2, runs: 1, texts: { 'src/m.ts': 'two' }, cases: { 'a.test.ts': [] } }],
    });
    // One landing is one place: the file it finished shares it with the one it ran in part.
    expect(places.get('b.test.ts')).toEqual({ commit: 'P', first: DAY2, latest: DAY2, runs: 1, texts: { 'src/m.ts': 'two' }, cases: { 'a.test.ts': [] } });
  });

  it('carries a stand that ran a file in part into the next record, until a run finishes the file', () => {
    const held = record('P', DAY1, ['a.test.ts', 'b.test.ts']);
    const two = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), held, ran('R', ['a.test.ts'], ['b.test.ts']), undefined, {});
    const three = landAt(DAY3, snapshot('R', 'a.test.ts', 'b.test.ts'), two, ran('S', ['a.test.ts']), undefined, {});

    expect(three.standing).toEqual([
      { commit: 'P', files: ['b.test.ts'], first: DAY1, latest: DAY1, runs: 1, texts: {} },
      { commit: 'R', files: [], partly: ['b.test.ts'], cases: { 'b.test.ts': [] }, first: DAY2, latest: DAY2, runs: 1, texts: {} },
    ]);
    const { places } = testPlaces({ commit: 'S', runs: three, tests: ['b.test.ts'] });
    expect(places.get('b.test.ts')?.partly).toEqual([{ commit: 'R', first: DAY2, latest: DAY2, runs: 1, texts: {}, cases: { 'b.test.ts': [] } }]);

    const four = landAt(DAY3, snapshot('S', 'a.test.ts', 'b.test.ts'), three, ran('T', ['b.test.ts']), undefined, {});
    expect(four.standing).toEqual([{ commit: 'S', files: ['a.test.ts'], first: DAY3, latest: DAY3, runs: 1, texts: {} }]);
  });

  it('carries the landings of earlier runs outside a checkout, which all stand at one place', () => {
    const outside = (files: readonly string[], partly: readonly string[] = []) => {
      const { commit: _commit, ...run } = ran('', files, partly);
      return run;
    };
    const one = landAt(DAY1, undefined, undefined, outside(['a.test.ts', 'b.test.ts']), {}, {});
    const two = landAt(DAY2, { instrumentation: 'fixture', tests: [{ file: 'a.test.ts' }, { file: 'b.test.ts' }] }, one, outside(['b.test.ts'], ['a.test.ts']), {}, {});

    expect(two).toMatchObject({ latest: DAY2, runs: 2 });
    expect(whatLanded(two.landings).files).toEqual(['a.test.ts', 'b.test.ts']);
    expect(two.landings).toEqual([
      { files: ['a.test.ts'], first: DAY1, latest: DAY1, runs: 1, installed: {}, texts: {} },
      { files: ['b.test.ts'], partly: ['a.test.ts'], cases: { 'a.test.ts': [] }, first: DAY2, latest: DAY2, runs: 1, installed: {}, texts: {} },
    ]);
    const { places } = testPlaces({ commit: undefined, runs: two, tests: ['a.test.ts'] });
    expect(places.get('a.test.ts')).toEqual({ first: DAY1, latest: DAY1, runs: 1, texts: {}, partly: [{ first: DAY2, latest: DAY2, runs: 1, texts: {}, cases: { 'a.test.ts': [] } }] });
  });

  it('reads a record written before landings as one landing of its envelope, which names no texts', () => {
    const held = commitRunsIn(JSON.stringify({ commit: 'P', first: DAY1, latest: DAY2, runs: 2, files: ['a.test.ts'], installed: {} }), 'the runs record');
    const { places } = testPlaces({ commit: 'P', runs: held, tests: ['a.test.ts'] });

    expect(places.get('a.test.ts')).toEqual({ commit: 'P', first: DAY1, latest: DAY2, runs: 2 });
  });
});

describe('the runs record stores its landings', () => {
  it('stores each landing, and no list of files or install the landings already say', () => {
    const one = landAt(DAY1, snapshot('O', 'a.test.ts', 'b.test.ts'), undefined, ran('P', ['b.test.ts']), {}, {});
    const two = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), one, ran('P', ['a.test.ts']), {}, {});

    expect(two).toMatchObject({ commit: 'P', over: 'O', latest: DAY2, runs: 2 });
    expect(two.landings.map((landing) => [landing.files, landing.latest])).toEqual([[['b.test.ts'], DAY1], [['a.test.ts'], DAY2]]);
    expect(two).not.toHaveProperty('files');
    expect(two).not.toHaveProperty('first');
    expect(two).not.toHaveProperty('installed');
    expect(whatLanded(two.landings)).toEqual({ files: ['a.test.ts', 'b.test.ts'], installed: {} });
  });

  it('counts a run that observed nothing, and dates the record by it, leaving the landings as they were', () => {
    const one = landAt(DAY1, snapshot('O', 'a.test.ts'), undefined, ran('P', ['a.test.ts']), {}, {});
    // It laid no row of any test file, as a filter that matched none does: a run that laid
    // a row of one, even with none of its cases, ran it in part.
    const two = landAt(DAY2, snapshot('P', 'a.test.ts'), one, ranCases('P', [], {}), {}, {});

    expect(two).toEqual({ ...one, latest: DAY2, runs: 2 });
  });

  it('says which files its landings finished, and the install when every landing that finished one names the same', () => {
    expect(whatLanded([
      { files: ['b.test.ts'], installed: {} },
      { files: [], partly: ['c.test.ts'] },
      { files: ['a.test.ts'], installed: {} },
    ])).toEqual({ files: ['a.test.ts', 'b.test.ts'], installed: {} });
    expect(whatLanded([{ files: ['b.test.ts'], installed: {} }, { files: ['a.test.ts'] }])).toEqual({ files: ['a.test.ts', 'b.test.ts'] });
    expect(whatLanded([])).toEqual({ files: [] });
  });
});

describe('each landing names the machine it ran on', () => {
  const laptop: Machine = { arch: 'arm64', cores: 12, node: 'v24.1.0' };
  const runner: Machine = { arch: 'x64', cores: 4, node: 'v24.1.0', image: 'ubuntu24 20251117.1.0' };
  const on = (machines: Readonly<Record<string, Machine>>) => (file: string) => machines[file];

  it('keeps the machine on the run\'s landing, and reads it back from the record\'s text', () => {
    const one = landAt(DAY1, snapshot('O', 'a.test.ts'), undefined, { ...ran('P', ['a.test.ts']), machines: () => laptop }, {}, {});

    expect(one.landings).toEqual([{ files: ['a.test.ts'], first: DAY1, latest: DAY1, runs: 1, installed: {}, texts: {}, machine: laptop }]);
    expect(commitRunsIn(commitRunsText(one), 'the runs record').landings[0]?.machine).toEqual(laptop);
  });

  it('lands one landing per class of machine when the files of one run ran on two', () => {
    const one = landAt(DAY1, snapshot('O', 'a.test.ts', 'b.test.ts', 'c.test.ts'), undefined, {
      ...ran('P', ['a.test.ts', 'b.test.ts', 'c.test.ts']),
      machines: on({ 'a.test.ts': runner, 'c.test.ts': runner, 'b.test.ts': laptop }),
    }, {}, {});

    expect(one.landings.map((landing) => [landing.files, landing.machine])).toEqual([[['a.test.ts', 'c.test.ts'], runner], [['b.test.ts'], laptop]]);
    expect(whatLanded(one.landings).files).toEqual(['a.test.ts', 'b.test.ts', 'c.test.ts']);
  });

  it('leaves out a machine the record holds that is not one, and the fields of one that are not what they say', () => {
    const text = JSON.stringify({ commit: 'P', latest: DAY1, runs: 1, landings: [
      { files: ['a.test.ts'], machine: 'laptop' },
      { files: ['b.test.ts'], machine: { arch: 'x64', cores: 'four' } },
    ] });

    expect(commitRunsIn(text, 'the runs record').landings).toEqual([{ files: ['a.test.ts'] }, { files: ['b.test.ts'], machine: { arch: 'x64' } }]);
  });

  it('carries the machine into the stand of a file a later run at another commit did not run', () => {
    const one = landAt(DAY1, snapshot('O', 'a.test.ts', 'b.test.ts'), undefined, { ...ran('P', ['a.test.ts', 'b.test.ts']), machines: on({ 'a.test.ts': laptop, 'b.test.ts': runner }) }, {}, {});
    const two = landAt(DAY2, snapshot('P', 'a.test.ts', 'b.test.ts'), one, ran('R', ['a.test.ts']), {}, {});

    expect(two.standing).toEqual([{ commit: 'P', files: ['b.test.ts'], first: DAY1, latest: DAY1, runs: 1, installed: {}, texts: {}, machine: runner }]);
  });
});
