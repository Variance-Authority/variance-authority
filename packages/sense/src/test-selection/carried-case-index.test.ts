import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { digestString } from '../digest.js';
import { INSTRUMENTATION_ID, instrument } from '../instrument/index.js';
import { caseSectionsAt } from './case-record.js';
import { caseMotion } from './case-motion.js';
import { landRun } from './landing.js';
import { repinOwnLayer } from './milestone-repin.js';
import { markCarriedOwnStates, readOwnLayer, recordOwnCases, recordOwnRun, writeOwnLayer } from './own-layer.js';
import { coverageBlock } from './coverage-rows.js';
import { CrossingSets } from './crossing-sets.js';
import { decodeExecutionIndex } from './execution-format.js';
import { NO_OWNER } from './format-layout.js';
import { encodeSetExecutionIndex } from './execution-set-format.js';
import { coveringTests } from './reverse.js';
import { readTestCoverage } from './coverage-snapshot.js';
import { hunksByFile } from './placed.js';
import { testCoverageFile } from './record-location.js';
import type { CoverageModule, TestCoverage } from './coverage.js';

/**
 * A record whose case index holds a module, landed again by a run that did not
 * record that module while its text moved on disk. The snapshot re-cuts the
 * carried module's rows to the text on disk; these read whether the case index
 * beside them stands at the same lines, by asking it the question `variance
 * covering --line` asks.
 */

const FILE = 'src/math.ts';
const OTHER = 'src/other.ts';
const ONE = 'test/one.test.ts';
const TWO = 'test/two.test.ts';
const THREE = 'test/three.test.ts';

/** The line of each region that says which test runs it. */
const RUNS: Record<string, string> = { 'n + 1': ONE, 'n * 2': TWO };

const TEXT = 'export function a(n) {\n  return n + 1;\n}\n\nexport function b(n) {\n  return n * 2;\n}\n';
// Two lines written above the rest: every region keeps its address, two lines down.
const MOVED = `// one\n// two\n${TEXT}`;
// Callbacks told apart by their seat alone, and a third written in front of them
// with two lines above: the counter hands out another set of seats, so no
// address carries the rows onto the text on disk.
const SEATED = 'export default [\n  (n) => {\n    return n + 1;\n  },\n  (n) => {\n    return n * 2;\n  },\n];\n';
const RESEATED = '// one\n// two\nexport default [\n  (n) => {\n    return n - 1;\n  },\n  (n) => {\n    return n + 1;\n  },\n  (n) => {\n    return n * 2;\n  },\n];\n';
// Two methods of one name, each as long as the other: swapped, they move no line.
const method = (name: string, body: string): string => `export const ${name} = { render(n) {\n  const ${name} = ${body};\n  return ${name};\n} };\n`;
const [PLUS, TIMES] = [method('plus', 'n + 1'), method('times', 'n * 2')];
// The same two callbacks with a third written in front of them, then moved behind them.
const callbacks = (...bodies: string[]): string => `export default [\n${bodies.map((body) => `  (n) => {\n    const said = ${body};\n    return said;\n  },\n`).join('')}];\n`;
const OTHER_TEXT = 'export const other = 1;\n';

type Row = Omit<CoverageModule['blocks'][number], 'testFiles'>;

/** The regions of `text`, each with the tests of `tests` that ran it. */
function regionsOf(file: string, text: string, tests: readonly string[]): readonly { readonly block: Row; readonly ran: readonly string[] }[] {
  const lines = text.split('\n');
  return instrument(text, file, file)!.blocks.map((block) => {
    const { testFiles: _testFiles, ...row } = coverageBlock(text, block);
    if (row.kind === 'module') return { block: row, ran: tests };
    const body = lines.slice(row.startLine - 1, row.endLine).join('\n');
    const runner = Object.entries(RUNS).find(([marker]) => body.includes(marker))?.[1];
    return { block: row, ran: runner !== undefined && tests.includes(runner) ? [runner] : [] };
  });
}

function recording(file: string, text: string, tests: readonly string[], commit: string): TestCoverage {
  return {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit,
    tests: tests.map((test) => ({ file: test, complete: true, preconditions: [{ name: test, digest: digestString('') }] })),
    modules: [{
      file,
      sourceDigest: instrument(text, file, file)!.sourceDigest,
      instrumented: true,
      blocks: regionsOf(file, text, tests).map(({ block, ran }) => ({ ...block, testFiles: [...ran] })),
    }],
  };
}

const caseOf = (file: string): string => `${file} > runs`;

/**
 * The run's own case index: one case per test file, calling the functions of
 * `file` its test ran. The top level ran as the test file was imported, before
 * any case, so no case holds it.
 */
function casesOf(file: string, text: string, tests: readonly string[]): Uint8Array {
  const regions = regionsOf(file, text, tests);
  const sets = new CrossingSets(tests.length);
  sets.intern([]);
  return encodeSetExecutionIndex({
    tests: tests.map((test) => ({ id: caseOf(test), file: test, name: 'runs', endpoints: [{ method: 'GET', path: `/${test}`, answer: 'server' }] })),
    modules: [{
      file,
      blocks: regions.map(({ block }) => ({
        kind: block.kind, name: block.name, path: block.path, startLine: block.startLine, endLine: block.endLine, source: block.source,
      })),
      called: Uint32Array.from(regions, ({ block, ran }) => sets.intern(block.kind === 'module' ? [] : ran.map((test) => tests.indexOf(test)))),
      loaded: new Uint8Array(regions.length),
      owner: Uint32Array.from(regions, ({ block }) =>
        (block.owner === undefined ? NO_OWNER : regions.findIndex((region) => region.block.ordinal === block.owner))),
    }],
    sets: sets.pool(),
  });
}

/** The line of `text` that holds `marker`, counted from one. */
const lineOf = (text: string, marker: string): number => text.split('\n').findIndex((line) => line.includes(marker)) + 1;

interface Landed {
  /** The cases `covering --line` names at each marker's line of the text on disk. */
  readonly covering: Record<string, readonly string[]>;
  /** The lines the rows and the case index hold each of `FILE`'s functions at. */
  readonly rows: readonly string[];
  readonly index: readonly string[] | undefined;
  /** The path each case asked, by its test file. */
  readonly asked: Readonly<Record<string, readonly string[] | undefined>>;
  /** What the index says moved in `FILE` since `ONE` and `TWO` ran the first text, by region. */
  readonly moved: { readonly regions: readonly string[]; readonly unmeasured: readonly string[]; readonly testFiles: readonly string[] };
}

interface Repository {
  readonly root: string;
  readonly cacheRoot: string;
  readonly git: (...args: string[]) => Promise<string>;
}

/** `body` over a fresh repository whose one commit holds `text` at `FILE`, then what the record at `coverageFile` holds of it. */
async function inRepository(text: string, moved: string, body: (at: Repository) => Promise<string>): Promise<Landed> {
  const scratch = await realpath(await mkdtemp(resolve(tmpdir(), 'variance-carried-index-')));
  const root = resolve(scratch, 'repository');
  const cacheRoot = resolve(scratch, 'cache');
  try {
    await mkdir(resolve(root, 'src'), { recursive: true });
    await mkdir(resolve(root, 'test'), { recursive: true });
    for (const test of [ONE, TWO, THREE]) await writeFile(resolve(root, test), '', 'utf8');
    await writeFile(resolve(root, FILE), text, 'utf8');
    await writeFile(resolve(root, OTHER), OTHER_TEXT, 'utf8');
    const git = async (...args: string[]): Promise<string> =>
      (await promisify(execFile)('git', args, { cwd: root })).stdout.trim();
    await git('init', '--quiet');
    await git('config', 'user.email', 'fixture@example.invalid');
    await git('config', 'user.name', 'Fixture');
    await git('add', '--all');
    await git('commit', '--quiet', '--message', 'the mainline');
    const coverageFile = await body({ root, cacheRoot, git });

    const rows = (await readTestCoverage(coverageFile)).modules.find((module) => module.file === FILE)!;
    const index = decodeExecutionIndex(caseSectionsAt(coverageFile).index!);
    const held = index.modules.find((module) => module.file === FILE);
    const [first] = (await git('rev-list', '--max-parents=0', 'HEAD')).split('\n');
    const motion = caseMotion(decodeExecutionIndex(casesOf(FILE, text, [ONE, TWO])), index, {
      diff: hunksByFile(await git('diff', '-U0', '--no-renames', first!, '--', FILE)),
    });
    const functions = (blocks: readonly { readonly kind: string; readonly name: string; readonly startLine?: number; readonly endLine?: number }[]) =>
      blocks.filter((block) => block.kind === 'function').map((block) => `${block.name} ${block.startLine}-${block.endLine}`);
    return {
      covering: Object.fromEntries(Object.keys(RUNS).map((marker) => [
        marker,
        coveringTests(index, { file: FILE, line: lineOf(moved, marker) }).map((test) => test.id).sort(),
      ])),
      rows: functions(rows.blocks),
      index: held === undefined ? undefined : functions(held.blocks),
      asked: Object.fromEntries(index.tests.map(({ file, endpoints }) => [file, endpoints?.map(({ path }) => path)])),
      moved: {
        regions: motion.regions.map((region) => `${region.name} ${region.startLine} ${region.motion}`),
        unmeasured: (motion.unmeasured ?? []).map((region) => `${region.name} ${region.startLine}`),
        testFiles: motion.testFiles.map((test) => test.file),
      },
    };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

const whole = (file: string) => ({ file, complete: true });

/**
 * The mainline's record over `text`, then `FILE` rewritten to `moved` and a run
 * of `THREE` landed over `recorded` alone, keeping its cases when `keeps` says so.
 * One that keeps none runs `THREE` in part: a run that finished a test file and
 * kept no cases leaves no case index to carry.
 */
function landOver(text: string, moved: string, keeps: boolean, recorded = OTHER): Promise<Landed> {
  return landThrough(text, [{ moved, recorded }], keeps);
}

/** {@link landOver} through several edits, each with a run of `THREE` landed over it. */
function landThrough(text: string, edits: readonly { readonly moved: string; readonly recorded: string }[], keeps = true): Promise<Landed> {
  return inRepository(text, edits.at(-1)!.moved, async ({ root, cacheRoot, git }) => {
    const first = await git('rev-parse', 'HEAD');
    const coverageFile = testCoverageFile(root, { cacheRoot });
    await landRun(coverageFile, recording(FILE, text, [ONE, TWO], first), root, cacheRoot, {
      fresh: casesOf(FILE, text, [ONE, TWO]),
      run: { tests: [whole(ONE), whole(TWO)], commit: first },
    });
    for (const { moved, recorded } of edits) {
      await writeFile(resolve(root, FILE), moved, 'utf8');
      await git('commit', '--quiet', '--all', '--message', 'an edit');
      const commit = await git('rev-parse', 'HEAD');
      const over = recorded === FILE ? moved : OTHER_TEXT;
      const run = recording(recorded, over, [THREE], commit);
      await landRun(coverageFile, keeps ? run : { ...run, tests: run.tests.map((test) => ({ ...test, complete: false })) }, root, cacheRoot, keeps
        ? { fresh: casesOf(recorded, over, [THREE]), run: { tests: [whole(THREE)], commit } }
        : undefined);
    }
    return coverageFile;
  });
}

/**
 * A checkout's record pinned at the mainline's first commit, holding a run of
 * `THREE` over `OTHER` alone; then a milestone over `text` at the next commit,
 * `FILE` rewritten to `moved` on disk, and the record repinned onto it.
 */
function repinOver(text: string, moved: string): Promise<Landed> {
  return inRepository(text, moved, async ({ root, cacheRoot, git }) => {
    const first = await git('rev-parse', 'HEAD');
    const coverageFile = testCoverageFile(root, { cacheRoot });
    await landRun(coverageFile, recording(OTHER, OTHER_TEXT, [THREE], first), root, cacheRoot, {
      fresh: casesOf(OTHER, OTHER_TEXT, [THREE]),
      run: { tests: [whole(THREE)], commit: first },
    });
    await writeOwnLayer(coverageFile, { pinned: { mainline: 'main', commit: first }, ran: [] });
    await git('commit', '--quiet', '--allow-empty', '--message', 'the milestone');
    const next = await git('rev-parse', 'HEAD');
    const milestone = testCoverageFile(root, { cacheRoot: resolve(cacheRoot, 'milestone') });
    await landRun(milestone, recording(FILE, text, [ONE, TWO], next), root, resolve(cacheRoot, 'milestone'), {
      fresh: casesOf(FILE, text, [ONE, TWO]),
      run: { tests: [whole(ONE), whole(TWO)], commit: next },
    });
    await writeFile(resolve(root, FILE), moved, 'utf8');
    const repinned = await repinOwnLayer(coverageFile, { mainline: 'main', commit: next, fetched: '', suite: 'default', coverage: milestone }, root);
    expect(repinned).toMatchObject({ repinned: true });
    return coverageFile;
  });
}

const EDITED = TEXT.replace('n * 2', 'n * 2 + 0');

/**
 * A milestone over `FILE` at the commit after the mainline's first, holding
 * `ONE` and `TWO`; then `b` edited and committed, `ONE` run over that edit, and
 * the record repinned onto the milestone. The cases `ONE` ran land on the
 * milestone's regions through the edit between the two texts.
 */
function repinOverEdit(): Promise<Landed> {
  return inRepository(TEXT, EDITED, async ({ root, cacheRoot, git }) => {
    const first = await git('rev-parse', 'HEAD');
    await git('commit', '--quiet', '--allow-empty', '--message', 'the milestone');
    const next = await git('rev-parse', 'HEAD');
    const milestone = testCoverageFile(root, { cacheRoot: resolve(cacheRoot, 'milestone') });
    await landRun(milestone, recording(FILE, TEXT, [ONE, TWO], next), root, resolve(cacheRoot, 'milestone'), {
      fresh: casesOf(FILE, TEXT, [ONE, TWO]),
      run: { tests: [whole(ONE), whole(TWO)], commit: next },
    });
    await writeFile(resolve(root, FILE), EDITED, 'utf8');
    await git('commit', '--quiet', '--all', '--message', 'the edit');
    const later = await git('rev-parse', 'HEAD');
    const coverageFile = testCoverageFile(root, { cacheRoot });
    await landRun(coverageFile, recording(FILE, EDITED, [ONE], later), root, cacheRoot, {
      fresh: casesOf(FILE, EDITED, [ONE]),
      run: { tests: [whole(ONE)], commit: later },
    });
    await writeOwnLayer(coverageFile, { pinned: { mainline: 'main', commit: first }, ran: [{ commit: later, files: [ONE] }] });
    const repinned = await repinOwnLayer(coverageFile, { mainline: 'main', commit: next, fetched: '', suite: 'default', coverage: milestone }, root);
    expect(repinned).toMatchObject({ repinned: true });
    return coverageFile;
  });
}

describe('a case index carried over a module whose text moved on disk', () => {
  it('keeps both groups after a shallow take clears provenance at one commit', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-carried-ledger-'));
    const coverageFile = resolve(root, 'coverage.bin');
    const commit = 'verified-commit';
    try {
      await writeOwnLayer(coverageFile, { ran: [{ commit, carriedFrom: [commit], files: [ONE] }, { commit, files: [TWO] }] });
      await markCarriedOwnStates(coverageFile, new Set());
      await recordOwnRun(coverageFile, commit, [whole(THREE)]);
      expect((await readOwnLayer(coverageFile))?.ran).toEqual([{ commit, files: [ONE, THREE, TWO] }]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps the verified sibling origin when a later take verifies the partial run too', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-carried-ledger-'));
    const coverageFile = resolve(root, 'coverage.bin');
    try {
      await writeOwnLayer(coverageFile, { ran: [{ commit: 'partial-run', carriedFrom: ['whole-run'], files: [ONE] }] });
      await markCarriedOwnStates(coverageFile, new Set(['whole-run', 'partial-run']));
      const origins = (await readOwnLayer(coverageFile))?.ran[0]?.carriedFrom;
      expect(origins).toContain('whole-run');
      expect(origins).toContain('partial-run');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps cases a run landed alone beside the row an earlier run measured, until a whole measured run lays both', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-carried-ledger-'));
    const coverageFile = resolve(root, 'coverage.bin');
    try {
      await writeOwnLayer(coverageFile, { ran: [{ commit: 'measured', files: [ONE, TWO] }] });
      await recordOwnCases(coverageFile, 'cased', [ONE, TWO]);
      expect(await readOwnLayer(coverageFile)).toEqual({
        ran: [{ commit: 'measured', files: [ONE, TWO] }],
        cased: [{ commit: 'cased', files: [ONE, TWO] }],
      });
      // A take verifies the commits of cases as it does a row's.
      await markCarriedOwnStates(coverageFile, new Set(['cased']));
      expect((await readOwnLayer(coverageFile))?.cased).toEqual([{ commit: 'cased', carriedFrom: ['cased'], files: [ONE, TWO] }]);
      // A partial measured run leaves its file's other cases where they stood; a whole one replaces them all.
      await recordOwnRun(coverageFile, 'later', [{ file: ONE, complete: false }, whole(TWO)]);
      expect(await readOwnLayer(coverageFile)).toEqual({
        ran: [{ commit: 'later', files: [ONE, TWO] }],
        cased: [{ commit: 'cased', carriedFrom: ['cased'], files: [ONE] }],
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('uses the newer milestone for a test whose previous commit is unavailable', async () => {
    const landed = await inRepository(TEXT, TEXT, async ({ root, cacheRoot, git }) => {
      const first = await git('rev-parse', 'HEAD');
      const coverageFile = testCoverageFile(root, { cacheRoot });
      await landRun(coverageFile, recording(OTHER, OTHER_TEXT, [ONE], first), root, cacheRoot);
      const unavailable = 'f'.repeat(first.length);
      await expect(git('cat-file', '-e', `${unavailable}^{commit}`)).rejects.toThrow();
      await writeOwnLayer(coverageFile, { pinned: { mainline: 'main', commit: first }, ran: [{ commit: unavailable, carriedFrom: [unavailable], files: [ONE] }] });

      await git('commit', '--quiet', '--allow-empty', '--message', 'the milestone');
      const next = await git('rev-parse', 'HEAD');
      const milestoneCache = resolve(cacheRoot, 'milestone');
      const coverage = testCoverageFile(root, { cacheRoot: milestoneCache });
      await landRun(coverage, recording(FILE, TEXT, [ONE, TWO], next), root, milestoneCache, {
        fresh: casesOf(FILE, TEXT, [ONE, TWO]), run: { tests: [whole(ONE), whole(TWO)], commit: next },
      });
      const repinned = await repinOwnLayer(coverageFile, { mainline: 'main', commit: next, fetched: '', suite: 'default', coverage }, root);
      expect(repinned).toMatchObject({ repinned: true, to: next, kept: [], dropped: [ONE], droppedBecause: { unplaceable: 1 } });
      return coverageFile;
    });

    expect(landed.covering).toEqual({ 'n + 1': [caseOf(ONE)], 'n * 2': [caseOf(TWO)] });
  });

  it('stands at the lines the rows were re-cut to, when the run kept no cases', async () => {
    const landed = await landOver(TEXT, MOVED, false);

    expect(landed.rows).toEqual(['a 3-5', 'b 7-9']);
    expect(landed.covering).toEqual({ 'n + 1': [caseOf(ONE)], 'n * 2': [caseOf(TWO)] });
    expect(landed.index).toEqual(landed.rows);
  });

  it('stands at the lines the rows were re-cut to, when the run kept cases of another module', async () => {
    const landed = await landOver(TEXT, MOVED, true);

    expect(landed.index).toEqual(landed.rows);
    expect(landed.covering).toEqual({ 'n + 1': [caseOf(ONE)], 'n * 2': [caseOf(TWO)] });
  });

  it.each([
    ['kept no cases', () => landOver(TEXT, EDITED, false)],
    ['kept cases of another module', () => landOver(TEXT, EDITED, true)],
    ['is repinned onto a newer milestone', () => repinOver(TEXT, EDITED)],
  ])('names no case on a region written over in place, though no line moved, when the run or record %s', async (_, land) => {
    expect((await land()).covering).toEqual({ 'n + 1': [caseOf(ONE)], 'n * 2': [] });
  });

  it.each([
    { apart: 'first', before: [PLUS, TIMES], after: [TIMES, PLUS] },
    { apart: 'second', before: [TIMES, PLUS], after: [PLUS, TIMES] },
  ])('says nothing moved when two methods of one name swapped places and the run loaded neither, the sum written $apart', async ({ before, after }) => {
    const landed = await landOver(before.join('\n'), after.join('\n'), true);

    expect(landed.moved).toEqual({ regions: [], unmeasured: [], testFiles: [] });
  });

  it('calls no region lost when its case was left out, though the record flagged the case only on a region beside it', async () => {
    const landed = await landThrough(callbacks('n + 1', 'n * 2'), [
      { moved: callbacks('n - 1', 'n + 1', 'n * 2'), recorded: FILE },
      { moved: callbacks('n + 1', 'n * 2', 'n - 1'), recorded: OTHER },
    ]);

    expect(landed.moved.regions).toEqual([]);
    expect(landed.moved.testFiles).toEqual([]);
    expect(landed.moved.unmeasured).toContain('anon#1 6');
  });

  it('keeps every case when the edit in place wrote a comment alone', async () => {
    const landed = await landOver(TEXT, TEXT.replace('n * 2;', 'n * 2; // twice'), true);

    expect(landed.covering).toEqual({ 'n + 1': [caseOf(ONE)], 'n * 2': [caseOf(TWO)] });
  });

  it('stands at the lines on disk, where no address carries the rows onto the text there', async () => {
    // A callback written in front of two others moves their seats, so no
    // callback's address names one region in both cuts: the rows are re-cut to
    // the text on disk, each callback taking what the top level took, and the
    // index stands beside them.
    const landed = await landOver(SEATED, RESEATED, false);

    expect(landed.rows).toEqual(['anon#0 4-6', 'anon#1 7-9', 'anon#2 10-12']);
    expect(landed.index).toEqual(landed.rows);
  });

  it('stands at the lines the run recorded, with the cases of the callback the edit left alone', async () => {
    // The run's rows replace the module's. A callback and two comment lines
    // written in front of the two leave each of them whole, five lines down:
    // each keeps the case that ran it, and the one written in front has none.
    const landed = await landOver(SEATED, RESEATED, false, FILE);

    expect(landed.index).toEqual(['anon#0 4-6', 'anon#1 7-9', 'anon#2 10-12']);
    expect(landed.covering).toEqual({ 'n + 1': [caseOf(ONE)], 'n * 2': [caseOf(TWO)] });
  });

  it('stands at the lines the rows were re-cut to, when the record is repinned onto a newer milestone', async () => {
    const landed = await repinOver(TEXT, MOVED);
    expect(landed.asked).toMatchObject({ [ONE]: [`/${ONE}`], [TWO]: [`/${TWO}`] });

    expect(landed.rows).toEqual(['a 3-5', 'b 7-9']);
    expect(landed.index).toEqual(landed.rows);
    expect(landed.covering).toEqual({ 'n + 1': [caseOf(ONE)], 'n * 2': [caseOf(TWO)] });
  });

  it('carries the milestone cases only onto the regions the checkout left alone, when the record is repinned', async () => {
    const landed = await repinOverEdit();

    expect(landed.covering).toEqual({ 'n + 1': [caseOf(ONE)], 'n * 2': [] });
  });
});
