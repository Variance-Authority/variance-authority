import { execFileSync } from 'node:child_process';
import { digestString } from '@variance-authority/core/format';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { indexOutput } from './index-command.js';
import { written } from './select-tested.fixture.js';

/**
 * A checkout of two packages where the record and the import graph hold different things.
 *
 * `thing` exports two functions. Its own test enters the first. Of the other package's tests,
 * `wide` enters both, `twin` the second alone and slower, and `loader` neither. `partial` loaded
 * the module and did not run all its cases. No run measures a JSON file, so only its import says
 * that `importer` reads the rate. `idle` opens `NOTICE` by a path no source can read.
 */
const THING = 'packages/thing/src/thing.ts';
const RATE = 'packages/app/src/rate.json';
const NOTICE = 'NOTICE';
const SOURCE = 'export function shared() {\n  return 1;\n}\nexport function beyond() {\n  return 2;\n}\n';

/** The test files, by the part each plays. */
export const TESTS = {
  own: 'packages/thing/test/own.test.ts',
  wide: 'packages/app/test/wide.test.ts',
  twin: 'packages/app/test/twin.test.ts',
  loader: 'packages/app/test/loader.test.ts',
  partial: 'packages/app/test/partial.test.ts',
  importer: 'packages/app/test/importer.test.ts',
  idle: 'packages/app/test/idle.test.ts',
} as const;

/** Each piece of a change: the file it is in, and that file's text without and with it. */
export const PIECES = {
  shared: { file: THING, from: 'return 1', to: 'return 10' },
  beyond: { file: THING, from: 'return 2;', to: 'return 20;' },
  added: { file: THING, from: 'export function beyond', to: 'export function added() {\n  return 3;\n}\nexport function beyond' },
  unrecorded: { file: RATE, from: '1', to: '2' },
  unplaced: { file: NOTICE, from: 'notice', to: 'changed' },
} as const;
type Piece = keyof typeof PIECES;

const THING_TEST = "import { shared } from '../../thing/src/thing';\nit('reads', () => shared());\n";
const TEXTS = {
  'package.json': '{"name":"root","private":true,"workspaces":["packages/*"]}\n',
  'variance.config.json': '{"suites":{"unit":{"kind":"unit"}}}\n',
  'packages/thing/package.json': '{"name":"thing"}\n',
  'packages/app/package.json': '{"name":"app"}\n',
  [THING]: SOURCE,
  [NOTICE]: 'notice\n',
  [TESTS.own]: THING_TEST,
  [TESTS.wide]: THING_TEST,
  [TESTS.twin]: THING_TEST,
  [TESTS.loader]: THING_TEST,
  [TESTS.partial]: THING_TEST,
  [TESTS.idle]: "import { readFileSync } from 'node:fs';\nit('reads', () => readFileSync(['NOT', 'ICE'].join('')));\n",
  [TESTS.importer]: "it('reads', () => {});\n",
};
const LATER = { [RATE]: '1\n', [TESTS.importer]: "import rate from '../src/rate.json';\nit('reads', () => rate);\n" };

export interface Evidence {
  /** What the record holds of `thing`: its text, another text of it, or there is no record. */
  readonly record: string;
  /** The source index is of the checkout, or of the commit before the rate file came. */
  readonly index: string;
}

/** The checkout at `root`, committed, recorded and indexed as `evidence` says. It moves the process there. */
export async function handover(root: string, { record, index }: Evidence): Promise<void> {
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = (message: string): void => {
    git('add', '-A');
    git('-c', 'user.name=Dev', '-c', 'user.email=dev@example.test', 'commit', '--quiet', '-m', message);
  };
  await written(root, TEXTS);
  git('init', '--quiet', '--initial-branch', 'main');
  commit('start');
  process.chdir(root);
  if (index === 'old') await indexOutput({ cwd: root });
  await written(root, LATER);
  commit('the rate');
  if (index === 'current') await indexOutput({ cwd: root });
  if (record !== 'none') await recorded(root, git('rev-parse', 'HEAD'), record === 'stale' ? `// older\n${SOURCE}` : SOURCE);
}

/** Leaves the files a piece may be in as they were committed, with `change` made on top. */
export async function changed(root: string, change: readonly string[]): Promise<void> {
  const texts: Record<string, string> = { [THING]: SOURCE, [NOTICE]: 'notice\n', [RATE]: '1\n' };
  for (const name of change) {
    const { file, from, to } = PIECES[name as Piece];
    texts[file] = texts[file]!.replace(from, to);
  }
  await written(root, texts);
}

/** The record of a run at `commit` that read `source` as the text of `thing`. */
async function recorded(root: string, commit: string, source: string): Promise<void> {
  const region = (ordinal: number, name: string, startLine: number, testFiles: readonly string[]) => ({
    ordinal, owner: 0, kind: 'function' as const, digest: digestString(name), name, path: name,
    startLine, endLine: startLine + 2, source: true, testFiles,
  });
  await writeTestCoverage(testCoverageFile(root, { suite: 'unit' }), {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit,
    tests: Object.values(TESTS).sort(codeUnitOrder).map((file) => ({
      file, complete: file !== TESTS.partial, preconditions: [], duration: file === TESTS.twin ? 2_000 : 1_000,
    })),
    modules: [{
      file: THING,
      sourceDigest: digestString(source),
      instrumented: true,
      blocks: [{
        ordinal: 0, kind: 'module' as const, digest: digestString('module'), name: '', path: 'module',
        startLine: 1, endLine: 6, source: true, testFiles: [TESTS.loader, TESTS.partial, TESTS.twin, TESTS.wide, TESTS.own],
      }, region(1, 'shared', 1, [TESTS.wide, TESTS.own]), region(2, 'beyond', 4, [TESTS.twin, TESTS.wide])],
    }],
  });
}
