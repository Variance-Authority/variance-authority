import { writeFile } from 'node:fs/promises';
import { digestString } from '@variance-authority/core/format';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { indexedAt, recordedAt, type Evidence } from './select-evidence.fixture.js';
import { written } from './select-tested.fixture.js';

/**
 * A checkout of two packages where the record and the import graph hold different things.
 *
 * `thing` exports two functions. Its own test enters the first. Of the other package's tests,
 * `wide` enters both, `twin` the second alone and slower, and `loader` neither. `partial` loaded
 * the module and did not run all its cases. `unseen` imports it, and no run recorded that test. No run measures a JSON file, so only its import says
 * that `importer` reads the rate. `idle` opens `NOTICE` by a path no source can read.
 */
const THING = 'packages/thing/src/thing.ts';
const RATE = 'packages/app/src/rate.json';
const NOTICE = 'NOTICE';
const SOURCE = 'export function shared() {\n  return 1;\n}\nexport function far() {\n  return 2;\n}\n';

/** The test files, by the part each plays. */
export const TESTS = {
  own: 'packages/thing/test/own.test.ts',
  wide: 'packages/app/test/wide.test.ts',
  twin: 'packages/app/test/twin.test.ts',
  loader: 'packages/app/test/loader.test.ts',
  partial: 'packages/app/test/partial.test.ts',
  unseen: 'packages/app/test/unseen.test.ts',
  importer: 'packages/app/test/importer.test.ts',
  idle: 'packages/app/test/idle.test.ts',
} as const;

/** Each piece of a change: the file it is in, and that file's text without and with it. */
export const PIECES = {
  shared: { file: THING, from: 'return 1', to: 'return 10' },
  far: { file: THING, from: 'return 2;', to: 'return 20;' },
  added: { file: THING, from: 'export function far', to: 'export function added() {\n  return 3;\n}\nexport function far' },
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
  [TESTS.unseen]: THING_TEST,
  [TESTS.idle]: "import { readFileSync } from 'node:fs';\nit('reads', () => readFileSync(['NOT', 'ICE'].join('')));\n",
  [TESTS.importer]: "it('reads', () => {});\n",
};
const LATER = { [RATE]: '1\n', [TESTS.importer]: "import rate from '../src/rate.json';\nit('reads', () => rate);\n" };

/** The checkout at `root`, committed, recorded and indexed as `evidence` says. It moves the process there. */
export async function handover(root: string, { record, index }: Evidence): Promise<void> {
  const commit = await indexedAt(root, index, TEXTS, LATER);
  if (record !== 'none') await recorded(root, commit, record === 'stale' ? `// older\n${SOURCE}` : SOURCE, record !== 'parts');
  if (record === 'apart') await ranElsewhere(root, commit, [TESTS.partial, TESTS.twin]);
}

/** Says beside the record of `commit` that `files` last ran at a commit this checkout does not hold. */
async function ranElsewhere(root: string, commit: string, files: readonly string[]): Promise<void> {
  const latest = new Date(0).toISOString();
  const here = Object.values(TESTS).filter((file) => file !== TESTS.unseen && !files.includes(file)).sort();
  await writeFile(commitRunsFile(testCoverageFile(root, { suite: 'unit' })), JSON.stringify({
    commit, latest, runs: 1, landings: [{ files: here, first: latest, latest, runs: 1 }], standing: [{ commit: 'f'.repeat(40), files }],
  }));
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

/** The record of a run at `commit` that read `source` as the text of `thing`. Unless `whole`, no test ran all its cases. */
async function recorded(root: string, commit: string, source: string, whole: boolean): Promise<void> {
  const region = (ordinal: number, name: string, startLine: number, testFiles: readonly string[]) => ({
    ordinal, owner: 0, kind: 'function' as const, digest: digestString(name), name, path: name,
    startLine, endLine: startLine + 2, source: true, testFiles,
  });
  const tests = Object.values(TESTS).filter((file) => file !== TESTS.unseen).map((file) => ({
    file, complete: whole && file !== TESTS.partial, preconditions: [], duration: file === TESTS.twin ? 2_000 : 1_000,
  }));
  await recordedAt(root, commit, tests, [{
    file: THING,
    sourceDigest: digestString(source),
    instrumented: true,
    blocks: [{
      ordinal: 0, kind: 'module' as const, digest: digestString('module'), name: '', path: 'module',
      startLine: 1, endLine: 6, source: true, testFiles: [TESTS.loader, TESTS.partial, TESTS.twin, TESTS.wide, TESTS.own],
    }, region(1, 'shared', 1, [TESTS.wide, TESTS.own]), region(2, 'far', 4, [TESTS.twin, TESTS.wide])],
  }]);
}
