import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { sourceCut } from '@variance-authority/sense/coverage';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { landRun } from '@variance-authority/sense/landing';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { kept } from '@variance-authority/sense/suites';
import { git } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { DEV, kindsOf, written } from './select-tested.fixture.js';

/** The two files a developer edits: one the record measures, and one it cannot. */
const CODE = 'src/code.ts';
const DATA = 'src/rate.json';
const FEED = 'src/feed.ts';

/** What each file reads as at a value of the model. */
const TEXT = {
  code: (value: string) => `export function price(n: number): number {\n  return n + '${value}'.length;\n}\nexport function spare(n: number): number {\n  return n;\n}\n`,
  data: (value: string) => `{ "rate": "${value}" }\n`,
} as const;
const FILE = { code: CODE, data: DATA } as const;
type Piece = keyof typeof FILE;

/** The test files, by the part each plays, with what each one enters and can fail by. */
const TESTS = { coder: 'test/coder.test.ts', spare: 'test/spare.test.ts', feeder: 'test/feeder.test.ts', both: 'test/both.test.ts' } as const;
export type Test = keyof typeof TESTS;
export const NAMES = Object.keys(TESTS) as Test[];
const ENTERS: Readonly<Record<Test, Readonly<Record<string, readonly string[]>>>> = {
  coder: { [CODE]: ['price'] },
  spare: { [CODE]: ['spare'] },
  feeder: { [FEED]: ['fed'] },
  both: { [CODE]: ['price'], [FEED]: ['fed'] },
};
const RESTS: Readonly<Record<Test, readonly Piece[]>> = { coder: ['code'], spare: [], feeder: ['data'], both: ['code', 'data'] };

const FILES = {
  'package.json': '{"name":"root"}\n',
  'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
  [FEED]: "import rate from './rate.json';\nexport function fed(): string {\n  return rate.rate;\n}\n",
  [CODE]: TEXT.code('first'),
  [DATA]: TEXT.data('first'),
  [TESTS.coder]: "import { price } from '../src/code';\nit('reads', () => price(1));\n",
  [TESTS.spare]: "import { spare } from '../src/code';\nit('reads', () => spare(1));\n",
  [TESTS.feeder]: "import { fed } from '../src/feed';\nit('reads', () => fed());\n",
  [TESTS.both]: "import { price } from '../src/code';\nimport { fed } from '../src/feed';\nit('reads', () => [price(1), fed()]);\n",
};

/** One step of a history: an edit of a piece to a text, an undo of a piece, or a step that takes nothing. */
export type Step = readonly string[];

/** A checkout at `root` whose first run of every test is over. The mainline has one commit that the branch lacks. */
export async function begun(root: string): Promise<void> {
  await written(root, FILES);
  await git(root, 'init', '--quiet', '--initial-branch', 'theirs');
  await git(root, 'add', '-A');
  await git(root, ...DEV, 'commit', '--quiet', '-m', 'first');
  await git(root, 'branch', 'mine');
  await written(root, { [DATA]: TEXT.data('second') });
  await git(root, ...DEV, 'commit', '--quiet', '-am', 'theirs');
  await git(root, 'checkout', '--quiet', 'mine');
  await landed(root, NAMES, NAMES);
}

/** What each step of a developer does to the checkout. */
const DOES: Readonly<Record<string, (root: string, piece: Piece, text: string) => Promise<unknown>>> = {
  edit: (root, piece, text) => written(root, { [FILE[piece]]: TEXT[piece](text) }),
  undo: (root, piece) => git(root, 'checkout', '--quiet', '--', FILE[piece]),
  commit: (root) => git(root, ...DEV, 'commit', '--quiet', '-am', 'mine'),
  switch: async (root) => git(root, 'checkout', '--quiet', await git(root, 'branch', '--show-current') === 'mine' ? 'theirs' : 'mine'),
  pull: (root) => git(root, ...DEV, 'merge', '--quiet', '--no-edit', 'theirs'),
};

/** Does what a developer does between two runs. */
export async function did(root: string, [step, piece, text]: Step): Promise<void> {
  await DOES[step!]!(root, piece as Piece, text!);
}

/** The tests the next run selects. */
export async function selected(root: string): Promise<ReadonlySet<Test>> {
  return kindsOf(TESTS, kept(await selectSuite({ root, suite: 'unit' }), Object.values(TESTS)));
}

/**
 * Lands a run of `ran` as a runner's seam does. A test is recorded whole where it finished and
 * passed: it fails on a broken text that it rests on, and one outside `finished` was cut short,
 * or was never started and Vitest names it. One in neither list was never started and is not
 * named, as Jest leaves it, so the record keeps what it held of it.
 */
export async function landed(root: string, ran: readonly Test[], finished: readonly Test[]): Promise<void> {
  const read = (file: string): string => readFileSync(join(root, file), 'utf8');
  const passed = (test: Test): boolean => !RESTS[test].some((piece) => read(FILE[piece]) === TEXT[piece]('broken'));
  await landRun(testCoverageFile(root, { suite: 'unit' }), {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit: await git(root, 'rev-parse', 'HEAD'),
    tests: ran.map((test) => ({ file: TESTS[test], complete: finished.includes(test) && passed(test), preconditions: [{ name: TESTS[test], digest: digestString(read(TESTS[test])) }] })),
    modules: [CODE, FEED].filter((file) => ran.some((test) => file in ENTERS[test])).map((file) => {
      const text = read(file);
      return {
        file,
        sourceDigest: digestString(text),
        instrumented: true,
        blocks: sourceCut(text, file, 'presence')!.rows.map((block) => ({
          ...block,
          testFiles: ran.filter((test) => block.kind === 'module' ? file in ENTERS[test] : ENTERS[test][file]?.includes(block.name))
            .map((test) => TESTS[test]).sort(),
        })),
      };
    }),
  }, root);
}
