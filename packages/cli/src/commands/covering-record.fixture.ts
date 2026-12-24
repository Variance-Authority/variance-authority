// compass: variance-authority.reach
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { encodeAsSetExecutionIndex, encodeExecutionIndex } from '@variance-authority/sense/execution';
import { repositoryLayers, testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { digestString } from '@variance-authority/core/format';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { hashObject } from './review-fixture.js';
import { scopedCheckouts } from './scoped-checkouts.fixture.js';

/**
 * A checkout whose `unit` record ran `src/pay.ts`, for the tests of how fresh
 * and how actual a `covering` answer says it is: the text the record's lines
 * are numbered in, and where, when and over which text each test file last ran.
 */

export const PAY = 'export function pay(amount: number): number {\n  if (amount < 0) {\n    return 0;\n  }\n  return amount;\n}\n';
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const iso = (ms: number): string => new Date(ms).toISOString();
export const sha = (commit: string | undefined): string => commit!.slice(0, 12);
/** What a record with no runs beside it says, in its JSON, of where its tests ran. */
export const unplaced = (commit: string | undefined): string =>
  `no runs record lies beside the snapshot, so every test is read as though it last ran at ${sha(commit)}`;
/** A runs record's fields for one run that landed `at` and finished `files` over `texts`, the commit's own unless named. */
export const oneRun = (at: string, files: readonly string[], texts: Record<string, string> = {}) =>
  ({ latest: at, runs: 1, landings: [{ files, first: at, latest: at, runs: 1, dirtyTexts: texts }] });
/** What a covering answer says of a test file the record could not place. */
export const ASSUMED = 'The record does not say where the test file named here last ran, so where it ran is assumed, not observed.\n';
/** What a stand at a commit this clone does not hold says of a file, in git's words with the fetch that brings it. */
export const HELD_NOT = "commit ffffffffffff is not in this checkout's object store. Fetch it with `git fetch origin ffffffffffffffffffffffffffffffffffffffff`, or check out every commit: `fetch-depth: 0` with `filter: tree:0` on `actions/checkout`";
/** How the reason git could not give `file` at a commit this clone does not hold begins. */
export const UNREAD = (file: string): RegExp => new RegExp(`^git could not give the text of ${file.replaceAll('.', '\\.')} where that run stood: commit ffffffffffff is not in this checkout's object store`);

/**
 * The index the record holds: `src/pay.test.ts` entered `pay`, and with `fee`,
 * `src/fee.test.ts` did too; no case ran its branch. With `refunds`,
 * `src/pay.test.ts` holds a second case, `r`, which enters `pay` or not. With
 * `flagged`, it holds a case `o` that ran `pay` or its branch over a text a run
 * over another text has landed on since, flagged there. With `unentered`, no
 * case but `o` crossed `src/pay.ts`. With `twin`, a second function named `pay`
 * stands at those lines, entered by the same cases.
 */
export function indexOf(
  fee = false,
  refunds?: 'enters' | 'idle',
  flagged?: 'pay' | 'branch',
  unentered = false,
  twin?: Lines,
): { readonly tests: readonly object[]; readonly modules: readonly object[] } {
  const tests = [
    { id: 'p', file: 'src/pay.test.ts', name: 'charges once' },
    ...(fee ? [{ id: 'f', file: 'src/fee.test.ts', name: 'charges a fee' }] : []),
    ...(refunds === undefined ? [] : [{ id: 'r', file: 'src/pay.test.ts', name: 'refunds' }]),
  ];
  const crossings = unentered ? [] : tests.flatMap((test, at) => (test.id !== 'r' || refunds === 'enters' ? [{ test: at, distance: 0 }] : []));
  const flag = (on: 'pay' | 'branch') => (flagged === on ? [{ test: tests.length, distance: 0, overwritten: true }] : []);
  return {
    tests: [...tests, ...(flagged === undefined ? [] : [{ id: 'o', file: 'src/pay.test.ts', name: 'overran' }])],
    modules: [{
      file: 'src/pay.ts',
      blocks: [
        { kind: 'function', name: 'pay', path: 'entry', startLine: 1, endLine: 6, source: true, crossings: [...crossings, ...flag('pay')] },
        { kind: 'branch', name: 'pay', path: 'if#0/then', startLine: 2, endLine: 4, source: true, crossings: flag('branch') },
        ...(twin === undefined ? [] : [{ kind: 'function', name: 'pay', path: 'entry', ...twin, source: true, crossings }]),
      ],
    }],
  };
}

interface Lines { readonly startLine: number; readonly endLine: number }

export interface Fixture {
  /** When the record's commit was committed, in ms; three days and an hour ago unless given. */
  readonly committed?: number;
  /** The commit the record names instead of the one it was made at; `null` for none. */
  readonly recordedAt?: string | null;
  /** The text whose digest the record holds for `src/pay.ts`, when not the committed one. */
  readonly ranOver?: string;
  /** The landing kept `ranOver` in the checkout's layer, as one over a dirty tree does. */
  readonly kept?: true;
  /** How the record holds `src/pay.ts`: an instrumented row unless given, `loaded` for a row the build did not instrument, `false` for none. */
  readonly row?: 'loaded' | false;
  /** The text of `src/setup.ts`, committed and loaded by `src/pay.test.ts` without instrumenting it, when given. */
  readonly setup?: string;
  /** The text of `src/setup.ts` the record holds `src/pay.test.ts` ran over, when not `setup`. */
  readonly setupRanOver?: string;
  /** `src/fee.test.ts` entered `pay` too. */
  readonly fee?: true;
  /** `src/pay.test.ts` holds a second case, `refunds`, that enters `pay` or not. */
  readonly refunds?: 'enters' | 'idle';
  /** `src/pay.test.ts` holds a case, `overran`, flagged on `pay` or on its branch: it ran there over a text a later run wrote over. */
  readonly flagged?: 'pay' | 'branch';
  /** No case but the flagged one crossed `src/pay.ts`: it is held there as having run it over a text written over since, and nowhere else. */
  readonly unentered?: true;
  /** The lines of a second function named `pay` the record holds in `src/pay.ts`. */
  readonly twin?: Lines;
  /**
   * A second commit, at `committed` ms, that the record names: it writes `pay`
   * to `src/pay.ts` when given, and `src/other.ts` otherwise.
   */
  readonly second?: { readonly committed: number; readonly pay?: string };
  /** The runs record written beside the snapshot, given the first commit and the record's. */
  readonly runs?: (first: string, recorded: string | undefined) => unknown;
}

export interface RecordFixture {
  /** A checkout whose `unit` record ran `src/pay.ts` at its first commit, or at the second when there is one. */
  readonly checkout: (options?: Fixture) => Promise<{ readonly at: string; readonly commit: string | undefined; readonly first: string }>;
  /** `covering` asked in `root`, in text and as the JSON of its one suite. */
  readonly ask: (root: string, ...argv: string[]) => Promise<{ readonly text: string; readonly json: Record<string, unknown> }>;
}

/** {@link RecordFixture}, under a cache of its own that the file's tests share and that is removed after them. */
export function recordFixture(): RecordFixture {
  const scoped = scopedCheckouts('variance-covering-record');

  const checkout: RecordFixture['checkout'] = async (options = {}) => {
    const { at, write } = await scoped();
    const date = (ms: number) => `@${String(Math.floor(ms / 1000))} +0000`;
    const git = (args: readonly string[], when?: number) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        cwd: at,
        encoding: 'utf8',
        ...(when === undefined ? {} : { env: { ...process.env, GIT_COMMITTER_DATE: date(when), GIT_AUTHOR_DATE: date(when) } }),
      }).trim();
    git(['init', '--quiet', '--initial-branch', 'main']);
    await write('package.json', '{"name":"covering-record-fixture","private":true}\n');
    await write('variance.config.json', JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
    await write('src/pay.ts', PAY);
    await write('src/pay.test.ts', "import { pay } from './pay';\nexport const paid = pay(1);\n");
    if (options.fee === true) await write('src/fee.test.ts', "import { pay } from './pay';\nexport const fee = pay(2);\n");
    if (options.setup !== undefined) await write('src/setup.ts', options.setup);
    git(['add', '.']);
    git(['commit', '--quiet', '-m', 'pay'], options.committed ?? Date.now() - (3 * DAY + HOUR));
    const first = git(['rev-parse', 'HEAD']);
    if (options.second !== undefined) {
      await (options.second.pay === undefined ? write('src/other.ts', 'export const other = 1;\n') : write('src/pay.ts', options.second.pay));
      git(['add', '.']);
      git(['commit', '--quiet', '-m', 'second'], options.second.committed);
    }
    const commit = options.recordedAt === null ? undefined : options.recordedAt ?? git(['rev-parse', 'HEAD']);

    // Under CI nothing builds the source index implicitly; the fixture publishes it, as the pipeline's `variance index` step does.
    await updateSourceIndex(at);

    const file = testCoverageFile(at, { suite: 'unit' });
    await mkdir(dirname(file), { recursive: true });
    const testFiles = ['src/pay.test.ts', ...(options.fee === true ? ['src/fee.test.ts'] : [])];
    const pay = {
      file: 'src/pay.ts',
      sourceDigest: digestString(options.ranOver ?? options.second?.pay ?? PAY),
      // A landing names the text each row was cut from by its git blob too, as the source index names a file on disk.
      sourceBlob: hashObject(options.ranOver ?? options.second?.pay ?? PAY),
      instrumented: options.row === undefined,
      // A module has regions exactly when the build instrumented it.
      blocks: options.row !== undefined ? [] : [{
        ordinal: 0, kind: 'module' as const, digest: digestString('module src/pay.ts'), name: 'src/pay.ts', path: 'module',
        startLine: 1, endLine: 6, source: true, testFiles,
      }, {
        // The case index's function, at the lines it cut it at: both cuts were made at one text.
        ordinal: 1, kind: 'function' as const, digest: digestString('function src/pay.ts pay'), name: 'pay', path: 'entry',
        startLine: 1, endLine: 6, source: true, testFiles,
      }, ...(options.twin === undefined ? [] : [{
        ordinal: 2, kind: 'function' as const, digest: digestString('function src/pay.ts pay twin'), name: 'pay', path: 'entry',
        ...options.twin, source: true, testFiles,
      }])],
    };
    await writeTestCoverage(file, {
      version: 3,
      instrumentation: INSTRUMENTATION_ID,
      ...(commit === undefined ? {} : { commit }),
      tests: testFiles.map((test) => ({
        file: test,
        complete: true,
        // A module the run loaded without instrumenting it is a precondition of the test file that loaded it.
        preconditions: options.setup === undefined || test !== 'src/pay.test.ts' ? [] : [{ name: 'src/setup.ts', digest: digestString(options.setupRanOver ?? options.setup) }],
      })),
      modules: [
        ...(options.row === false ? [] : [pay]),
        ...(options.setup === undefined ? [] : [{ file: 'src/setup.ts', sourceDigest: digestString(options.setupRanOver ?? options.setup), sourceBlob: hashObject(options.setupRanOver ?? options.setup), instrumented: false, blocks: [] }]),
      ],
    }, {
      // The row spelling cannot hold a flagged case; the set spelling can.
      index: (options.flagged === undefined ? encodeExecutionIndex : encodeAsSetExecutionIndex)(
        indexOf(options.fee === true, options.refunds, options.flagged, options.unentered === true, options.twin) as Parameters<typeof encodeExecutionIndex>[0],
      ),
    });
    if (options.kept === true && options.ranOver !== undefined) {
      // A landing names a kept text by its digest's hex, in the layer's `.texts`.
      const kept = join(repositoryLayers(at).top, '.texts', digestString(options.ranOver).replace(/^[^:]+:/u, ''));
      await mkdir(dirname(kept), { recursive: true });
      await writeFile(kept, options.ranOver);
    }
    const runs = options.runs?.(first, commit);
    if (runs !== undefined) await writeFile(commitRunsFile(file), typeof runs === 'string' ? runs : JSON.stringify(runs));
    return { at, commit, first };
  };

  const ask: RecordFixture['ask'] = async (root, ...argv) => {
    const run = async (format: string[]) => {
      let out = '';
      let err = '';
      await main(['covering', '--root', root, ...argv, ...format], { out: (text) => (out += text), err: (text) => (err += text) });
      return out + err;
    };
    const raw = await run(['--format', 'json']);
    if (!raw.startsWith('{')) throw new Error(raw);
    const said = JSON.parse(raw) as { readonly suites?: readonly Record<string, unknown>[] } & Record<string, unknown>;
    return { text: await run([]), json: said.suites?.[0] ?? said };
  };

  return { checkout, ask };
}
