// compass: variance-authority.reach
import { execFileSync } from 'node:child_process';
import { digestString } from '@variance-authority/core/format';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { join } from 'node:path';
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { encodeAsSetExecutionIndex, encodeExecutionIndex } from '@variance-authority/sense/execution';
import { mainlineReadRoot, writeFetchedMainline } from '@variance-authority/sense/mainline';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { updateSourceIndex } from '@variance-authority/sense/published';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { oneRun } from './covering-record.fixture.js';
import { scopedCheckouts } from './scoped-checkouts.fixture.js';
import { keptBreakKey } from '../../../sense/src/janus/kept.js'; // sense publishes no key of a kept break
import { layAttempts } from '../../../sense/src/test-selection/attempts-kept.js'; // sense publishes no writer of attempts
import type { RecordedAttempt } from '../../../sense/src/test-selection/attempts-record.js';
import { sourceCut } from '../../../sense/src/test-selection/coverage-rows.js';
import { regionKey } from '../../../sense/src/test-selection/region-key.js';
import { writeOwnLayer } from '../../../sense/src/test-selection/own-layer.js'; // sense publishes no writer of the ledger

/**
 * A two-package checkout whose `unit` record holds package a's `pay.ts`:
 * `pay`, entered by its own package's case `charges`, with a branch no case
 * entered; `fee`, its branch and the continuation after it, entered only by
 * package b's case `uses fee`; and `refund`, which no case entered. `charges`
 * also enters `split` in a's `split.ts` and the callback it passes to `map`,
 * `uses fee` also enters `rate` in a's `rate.ts`, and no case enters `other` in
 * b's `other.ts`.
 */

export const PAY = [
  'export function pay(amount: number): number {',
  '  return amount;',
  '}',
  '',
  'export function fee(amount: number): number {',
  '  if (amount > 10) {',
  '    return 1;',
  '  }',
  '  return 0;',
  '}',
  '',
  'export function refund(amount: number): number {',
  '  return -amount;',
  '}',
  '',
].join('\n');

/** The own test file; `charges` is declared on line 5. */
export const PAY_TEST = "import { it } from 'vitest';\nimport { pay } from './pay';\nimport { split } from './split';\n\nit('charges', () => {\n  pay(split(2));\n});\n";

const USE_TEST = "import { it } from 'vitest';\nimport { fee } from '../../a/src/pay';\n\nit('uses fee', () => {\n  fee(20);\n});\n";

export const block = (name: string, startLine: number, endLine: number, tests: readonly number[], kind = 'function', path = 'entry') => ({
  kind, name, path, startLine, endLine, source: true, crossings: tests.map((test) => ({ test, distance: 0 })),
});

/** What a fixture record holds: its cases, and the regions each module's cases entered. */
export type GrowIndex = typeof INDEX | {
  readonly tests: readonly { readonly id: string; readonly file: string; readonly name: string; readonly stopped?: boolean }[];
  readonly modules: readonly { readonly file: string; readonly blocks: readonly (ReturnType<typeof block> & { readonly loaded?: true })[] }[];
};

/** How a checkout departs from the one suite `unit` holding {@link INDEX}. */
export interface GrowCheckout {
  /** Each declared suite, of the kind its name says, with its record, or `null` for none. */
  readonly suites?: Readonly<Record<string, GrowIndex | null>>;
  /** The root config's scope policy, written before opening any records. */
  readonly grow?: { readonly slices?: readonly { readonly glob: string; readonly colour: string }[]; readonly support?: readonly string[] };
  /** No `variance.config.json`: the one record lies where a repository without suites keeps it. */
  readonly undeclared?: true;
  /** A second commit that rewrites `refund`'s body, after the record, and adds a README no suite can record. */
  readonly refundEdited?: true;
  /** A second commit that writes a constant on line 11, outside every function, after the record. */
  readonly moduleEdited?: true;
  /** A second commit that writes `pay.ts` as this text, after the record. */
  readonly payEdited?: string;
  /** A second commit that adds a line to the own test file, after the record. */
  readonly testEdited?: true;
  /** Every record says it was made at a commit this checkout's git cannot read. */
  readonly unreadCommit?: true;
  /** Package a's test file, in place of {@link PAY_TEST}. */
  readonly payTest?: string;
  /** Every record keeps attempts: those of these whose case its index holds, by the index's id; absent, no record kept any. */
  readonly attempts?: readonly RecordedAttempt[];
  /**
   * A second commit writing `pay` as its text, adding the files `add` names and removing those `drop` names, and the
   * suites recorded at it; every record then names the commit it was made at.
   */
  readonly later?: { readonly pay: string; readonly add?: Readonly<Record<string, string>>; readonly drop?: readonly string[]; readonly suites: Readonly<Record<string, GrowIndex>> };
  /**
   * The text every record's run ran over of each file named, by the digest its snapshot gives it as an instrumented
   * module and its runs record, when one is written, gives the run, as a run over uncommitted edits records it; the
   * checkout holds each text uncommitted when `uncommitted`.
   */
  readonly ranOver?: Readonly<Record<string, string>>;
  readonly uncommitted?: true;
  /**
   * The mainline's record every suite's record was laid on, kept where a fetch keeps it at the first commit and named
   * in a ledger beside each record; absent or `null`, no record names one.
   */
  readonly base?: GrowIndex | null;
  /** The mainline's record the suites named here were laid on, in place of {@link base}. */
  readonly bases?: Readonly<Record<string, GrowIndex>>;
  /**
   * How {@link base} is laid: pinned as a partial run's, for every suite or those named, named and not kept, or not
   * named beside the suites in `bare`.
   */
  readonly laid?: { readonly partial?: true | readonly string[]; readonly unkept?: true; readonly bare?: readonly string[] };
}

/** The record's index: case 0 is package a's `charges`, case 1 package b's `uses fee`. */
export const INDEX = {
  tests: [
    { id: 'c', file: 'packages/a/src/pay.test.ts', name: 'charges', stopped: false },
    { id: 'u', file: 'packages/b/src/use.test.ts', name: 'uses fee', stopped: false },
  ],
  modules: [
    {
      file: 'packages/a/src/pay.ts',
      blocks: [
        block('pay', 1, 3, [0]), block('pay', 2, 2, [], 'branch', 'if#0/else'),
        block('fee', 5, 10, [1]), block('fee', 6, 8, [1], 'branch', 'if#0/then'), block('fee', 9, 9, [1], 'continuation', 'if#0/after'),
        block('refund', 12, 14, []),
      ],
    },
    { file: 'packages/a/src/rate.ts', blocks: [block('rate', 1, 3, [1])] },
    { file: 'packages/a/src/split.ts', blocks: [block('split', 1, 3, [0]), block('split/map.arg0', 2, 2, [0])] },
    { file: 'packages/b/src/other.ts', blocks: [block('other', 1, 3, [])] },
  ],
};

/** A checkout holding {@link INDEX} as its `unit` record, under a cache the file's tests share and that is removed after them. */
export function growFixture(): { readonly checkout: (options?: GrowCheckout) => Promise<string>; readonly grow: (root: string, ...argv: string[]) => Promise<{ readonly code: number; readonly out: string; readonly err: string }> } {
  const scoped = scopedCheckouts('variance-grow');

  const checkout = async (options: GrowCheckout = {}): Promise<string> => {
    const { at, write } = await scoped();
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: at, encoding: 'utf8' });
    git('init', '--quiet', '--initial-branch', 'main');
    await write('package.json', '{"name":"grow-fixture","private":true,"workspaces":["packages/*"]}\n');
    const suites = options.suites ?? { unit: INDEX };
    if (options.undeclared !== true) {
      await write('variance.config.json', JSON.stringify({
        suites: Object.fromEntries(Object.keys(suites).map((name) => [name, { kind: name }])),
        grow: options.grow,
      }));
    }
    await write('packages/a/package.json', '{"name":"a"}\n');
    await write('packages/b/package.json', '{"name":"b"}\n');
    await write('packages/a/src/pay.ts', PAY);
    await write('packages/a/src/split.ts', 'export function split(amount: number): number {\n  return amount / 2;\n}\n');
    await write('packages/a/src/rate.ts', 'export function rate(): number {\n  return 2;\n}\n');
    await write('packages/a/src/pay.test.ts', options.payTest ?? PAY_TEST);
    await write('packages/b/src/use.test.ts', USE_TEST);
    await write('packages/a/src/table.ts', 'export const table = [1, 2];\n');
    await write('packages/b/src/other.ts', 'export function other(): number {\n  return 1;\n}\n');
    git('add', '.');
    git('commit', '--quiet', '-m', 'pay');
    // Under CI nothing builds the source index implicitly; the fixture publishes it, as the pipeline's `variance index` step does.
    await updateSourceIndex(at);
    const ranModules = Object.entries(options.ranOver ?? {}).map(([file, text]) => ({
      file, sourceDigest: digestString(text), instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module' as const, digest: `block:${file}`, name: '', path: 'module', startLine: 1, endLine: 1, source: true, testFiles: [] }],
    }));
    // The runs record says the same texts the record's modules do, so a run over uncommitted edits is dated over them.
    const ranTexts = Object.fromEntries(Object.entries(options.ranOver ?? {}).map(([file, text]) => [file, digestString(text)]));
    const record = async (suite: string, index: GrowIndex, commit: string | undefined, laid?: string) => {
      const file = laid ?? testCoverageFile(at, options.undeclared === true ? {} : { suite });
      await mkdir(dirname(file), { recursive: true });
      // The set spelling records no depth, so a record with one is written in the row spelling.
      const cases = index.modules.some((module) => module.blocks.some((one) => one.crossings.some((crossing) => crossing.distance !== 0)))
        ? encodeExecutionIndex(index as Parameters<typeof encodeExecutionIndex>[0])
        : encodeAsSetExecutionIndex(index as Parameters<typeof encodeAsSetExecutionIndex>[0]);
      await writeTestCoverage(file, { version: 3, instrumentation: 'fixture-instrumentation', tests: [], modules: ranModules, ...(commit === undefined ? {} : { commit }) }, {
        index: cases,
        // The addon lays the section against the record's own index, as a run that ran every case of it does.
        ...(options.attempts === undefined ? {} : { attempts: layAttempts(undefined, undefined, [{ attempts: options.attempts.filter((row) => index.tests.some((test) => test.id === row.case)), ran: index.tests.map((test) => test.id) }], cases) }),
      });
      if (options.ran === true && commit !== undefined) {
        await writeFile(commitRunsFile(file), JSON.stringify({ commit, ...oneRun(new Date().toISOString(), [...new Set(index.tests.map((test) => test.file))], ranTexts) }));
      }
    };
    const head = () => git('rev-parse', 'HEAD').trim();
    const first = options.unreadCommit === true ? 'f'.repeat(40) : options.later === undefined && options.ran !== true ? undefined : head();
    const milestone = head();
    const laidOn = async (suite: string): Promise<void> => {
      const base = options.bases?.[suite] ?? options.base;
      if (base === undefined || base === null || options.laid?.bare?.includes(suite) === true) return;
      const cache = cacheRootFor(at);
      const named = options.laid?.partial;
      const partial = named === true || named?.includes(suite) === true ? { partial: true as const } : {};
      if (options.laid?.unkept === true) {
        // Checkouts made in the same second share their commit, and with it the cache another one kept the record in.
        await rm(join(mainlineReadRoot(cache, suite), milestone), { recursive: true, force: true });
      } else {
        await record(suite, base, milestone, join(mainlineReadRoot(cache, suite), milestone, 'coverage.bin'));
        await writeFetchedMainline(cache, suite, { mainline: 'main', commit: milestone, fetched: new Date().toISOString(), ...partial });
      }
      await writeOwnLayer(testCoverageFile(at, { suite }), { pinned: { mainline: 'main', commit: milestone, ...partial }, ran: [] });
    };
    for (const [suite, index] of Object.entries(suites)) {
      if (index === null) continue;
      await record(suite, index, first);
      await laidOn(suite);
    }
    if (options.later !== undefined) {
      await write('packages/a/src/pay.ts', options.later.pay);
      for (const [file, text] of Object.entries(options.later.add ?? {})) await write(file, text);
      for (const file of options.later.drop ?? []) git('rm', '--quiet', file);
      git('add', '.');
      git('commit', '--quiet', '-m', 'later');
      for (const [suite, index] of Object.entries(options.later.suites)) {
        await record(suite, index, head());
        await laidOn(suite);
      }
    }
    if (options.refundEdited === true) {
      await write('packages/a/src/pay.ts', PAY.replace('  return -amount;', '  return 0 - amount;'));
      await write('packages/a/README.md', '# a\n');
      git('add', '.');
      git('commit', '--quiet', '-m', 'refund');
    }
    if (options.moduleEdited === true) {
      await write('packages/a/src/pay.ts', PAY.split('\n').map((line, at) => (at === 10 ? 'export const VAT = 2;' : line)).join('\n'));
      git('commit', '--quiet', '-am', 'vat');
    }
    if (options.payEdited !== undefined) await write('packages/a/src/pay.ts', options.payEdited);
    if (options.testEdited === true) await write('packages/a/src/pay.test.ts', `${PAY_TEST}// charges once\n`);
    if (options.payEdited !== undefined || options.testEdited === true) git('commit', '--quiet', '-am', 'edit');
    if (options.edited !== undefined) {
      for (const [file, text] of Object.entries(options.edited)) await write(file, text);
      git('add', '.');
      git('commit', '--quiet', '-m', 'edited');
    }
    if (options.uncommitted === true) for (const [file, text] of Object.entries(options.ranOver ?? {})) await write(file, text);
    return at;
  };

  const grow = async (root: string, ...argv: string[]) => {
    let out = '';
    let err = '';
    const code = await main(['grow', '--root', root, ...argv], { out: (text) => (out += text), err: (text) => (err += text) });
    return { code, out, err };
  };

  return { checkout, grow };
}

/** A branch and its kept identity as the source cut spells them. */
export function keptBranch(file: string, source: string, line: number) {
  const mode = 'presence' as const;
  const cut = sourceCut(source, file, mode)!;
  const row = cut.rows.find((row) => row.kind === 'branch' && row.startLine === line)!;
  const identity = { key: regionKey(row), digest: row.digest };
  return {
    path: row.path,
    read: { module: file, digests: [digestString(source)], mode, regions: [identity] },
    key: (operator: string) => keptBreakKey(file, identity, source, cut.blocks[row.ordinal]!, operator),
  };
}
