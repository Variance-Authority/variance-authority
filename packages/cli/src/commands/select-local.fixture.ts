import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { landRun } from '@variance-authority/sense/landing';
import { npmLock } from './select-install-fixture.js';
import { commands } from './select-native.fixture.js';
import { recordOfRun } from './select-evidence.fixture.js';
import { selectSuite } from './select-command.js';
import { shared } from './select-regions.fixture.js';
import { checkout } from './select-standing.fixture.js';

/** What each test file enters, by the module that holds it: `far` and `near` enter one function each of `src/shared.ts`. */
const ENTERS: Readonly<Record<string, Readonly<Record<string, readonly string[]>>>> = {
  far: { 'src/shared.ts': ['forFar'] },
  near: { 'src/shared.ts': ['forNear'] },
  pad: { 'src/pad.ts': [] },
  rate: {},
};

export const TEST = (name: string): string => `test/${name}.test.ts`;

const FILES: Readonly<Record<string, string>> = {
  'package-lock.json': npmLock('1.3.0'),
  'src/shared.ts': shared('n + 1', 'n * 2'),
  'src/pad.ts': "import 'left-pad';\nexport const pad = 1;\n",
  'src/rate.json': '{ "rate": 1 }\n',
  [TEST('far')]: "import '../src/shared.js';\n",
  [TEST('near')]: "import '../src/shared.js';\n",
  [TEST('pad')]: "import '../src/pad.js';\n",
  [TEST('rate')]: "import '../src/rate.json';\n",
};

/** How a run of a test ended, and what it entered where that is not what `ENTERS` says. */
export interface Ran {
  readonly complete?: boolean;
  readonly entered?: Readonly<Record<string, readonly string[]>>;
}

/**
 * A checkout whose four tests ran at its commit, or over the uncommitted edits `first` holds, or not at
 * all where it is `null`. `edit` writes or, for `null`, removes files;
 * `ran` lands a run of the tests named over what the disk then holds; `runs` names the tests a
 * selection leaves to run, as TypeScript and the native executable alone must both say.
 */
export async function recorded(more: Readonly<Record<string, string>> = {}, first: Readonly<Record<string, string>> | null = {}) {
  const repo = checkout();
  repo.commit({ ...FILES, ...more }, 'P');
  const { root } = repo;
  const { native, oracle } = commands(root);
  const edit = (files: Readonly<Record<string, string | null>>): void => {
    for (const [file, text] of Object.entries(files)) {
      const path = join(root, file);
      if (text === null) rmSync(path);
      else {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text);
      }
    }
  };
  /** What a run of `names` holds before it lands, read from the disk as it is now. */
  const run = (names: readonly string[], { complete = true, entered }: Ran = {}) => recordOfRun(root, repo.git('rev-parse', 'HEAD'), names.map((name) => ({
    // After the edits before it, as a real run starts.
    test: { file: TEST(name), complete, start: Date.now() + 1_000, preconditions: [{ name: TEST(name), digest: digestString(readFileSync(join(root, TEST(name)), 'utf8')) }] },
    entered: entered ?? ENTERS[name] ?? {},
  })));
  const ran = (names: readonly string[], how?: Ran): Promise<void> => landRun(repo.file, run(names, how), root);
  /** `variance select` as both entry points answer it. */
  const select = (): { readonly stdout: string; readonly stderr: string } => {
    const args = ['select', '--format', 'plain'];
    const [expected, actual] = [oracle(args), native(args)];
    expect(expected.status, expected.stderr).toBe(0);
    expect([actual.status, actual.stdout, actual.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
    return expected;
  };
  const left = (skipped: ReadonlySet<string>): readonly string[] => readdirSync(join(root, 'test'))
    .filter((file) => file.endsWith('.test.ts') && !skipped.has(`test/${file}`)).map((file) => file.slice(0, -'.test.ts'.length)).sort();
  const runs = (): readonly string[] => left(new Set(select().stdout.split('\n')));
  /** The tests a run with a budget of nothing is left with. */
  const budgeted = async (): Promise<readonly string[]> => left(new Set((await selectSuite({ root, budget: 0 })).skip));
  edit(first ?? {});
  if (first !== null) await ran(['far', 'near', 'pad', 'rate']);
  expect(oracle(['index', '--wait']).status).toBe(0);
  return { ...repo, root, edit, ran, run, runs, said: () => select().stderr, budgeted, land: (held: ReturnType<typeof run>) => landRun(repo.file, held, root) };
}
