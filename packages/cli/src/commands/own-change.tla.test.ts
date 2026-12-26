import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { afterEach, onTestFinished, vi } from 'vitest';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/own-change.cases.json' with { type: 'json' };
import { PUSH, cloneOf, git, publishTo, shareConfig } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { recordOfRun } from './select-evidence.fixture.js';
import { npmLock } from './select-install-fixture.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/OwnChange.tla */

const SUITE = { suite: 'unit' } as const;
const SETUP = 'test/setup.ts';
const BUMPED = "import pad from 'left-pad';\nit('runs', () => pad(1));\n";
const testOf = (name: string) => `test/${name}.test.ts`;
const sourceOf = (name: string, returned: number) => `export function ${name}() {\n  return ${returned};\n}\n`;
const bridge = (over: boolean) => over
  ? "import { mine } from './mine';\nexport function bridge() {\n  return mine();\n}\n"
  : sourceOf('bridge', 0);
/** A file that imports `mine` and calls it from a function that no test enters. */
const importer = (returned: number) =>
  `import { mine } from './mine';\n${sourceOf('importer', returned)}export const viaMine = () => mine();\n`;
/** One file of three functions: two that a test each enters, and `rest`, which none does. */
const halves = (half: number, rest: number, beside: number) =>
  sourceOf('half', half) + sourceOf('rest', rest) + sourceOf('beside', beside);
const testing = (...names: readonly string[]) =>
  `${names.map((name) => `import { ${name} } from '../src/${name}';\n`).join('')}it('runs', () => [${names.map((name) => `${name}()`).join(', ')}]);\n`;

afterEach(() => {
  vi.unstubAllEnvs();
});

async function commit(root: string, message: string, files: Readonly<Record<string, string>>): Promise<string> {
  for (const [file, text] of Object.entries(files)) await writeFile(join(root, file), text);
  await git(root, 'add', '-A');
  await git(root, '-c', 'user.name=Dev', '-c', 'user.email=dev@example.test', 'commit', '--quiet', '-m', message);
  return git(root, 'rev-parse', 'HEAD');
}

replays('on $place with a record $record, where $setup changed the setup', cases, async ({ place, record, setup }) => {
  const directory = await mkdtemp(join(tmpdir(), 'variance-own-change-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const home = await realpath(directory);
  const origin = join(home, 'origin.git');
  const ci = join(home, 'ci');
  await git(home, 'init', '--quiet', '--bare', '--initial-branch', 'main', origin);
  await git(home, 'init', '--quiet', '--initial-branch', 'main', ci);
  await git(ci, 'remote', 'add', 'origin', origin);
  await mkdir(join(ci, 'src'));
  await mkdir(join(ci, 'test'));
  const behind = record !== 'at the base';
  const onBranch = record === 'on the branch';
  const mainSetup = setup === 'main' || setup === 'put back';

  const left = await commit(ci, 'the branch leaves here', {
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share', before: [SETUP] } }, share: shareConfig(home).share }),
    [SETUP]: 'globalThis.ready = 0;\n',
    'package-lock.json': npmLock('1.3.0'),
    'src/mine.ts': sourceOf('mine', 0),
    'src/main.ts': sourceOf('main', 0),
    'src/clear.ts': sourceOf('clear', 0),
    'src/same.ts': sourceOf('same', 0),
    'src/undone.ts': sourceOf('undone', 0),
    'src/half.ts': halves(0, 0, 0),
    'src/importer.ts': importer(0),
    'src/bridge.ts': bridge(!behind),
    [testOf('mine')]: testing('mine'),
    [testOf('main')]: testing('main'),
    [testOf('both')]: testing('mine', 'main'),
    [testOf('bridged')]: testing('bridge'),
    [testOf('clear')]: testing('clear'),
    [testOf('same')]: testing('same'),
    [testOf('mixed')]: testing('same', 'main'),
    [testOf('undone')]: testing('undone'),
    [testOf('half')]: testing('half', 'main'),
    [testOf('beside')]: "import { beside } from '../src/half';\nit('runs', () => beside());\n",
    [testOf('importer')]: testing('importer'),
    ...(behind ? {} : { [testOf('main-new')]: "it('runs', () => {});\n", [testOf('bumped')]: BUMPED }),
  });
  await git(ci, 'push', '--quiet', 'origin', 'main');
  await git(ci, 'fetch', '--quiet', 'origin');
  const entered = {
    mine: { 'src/mine.ts': ['mine'] },
    main: { 'src/main.ts': ['main'] },
    both: { 'src/main.ts': ['main'], 'src/mine.ts': ['mine'] },
    bridged: { 'src/bridge.ts': ['bridge'], ...(behind ? {} : { 'src/mine.ts': ['mine'] }) },
    clear: { 'src/clear.ts': ['clear'] },
    same: { 'src/same.ts': ['same'] },
    mixed: { 'src/main.ts': ['main'], 'src/same.ts': ['same'] },
    undone: { 'src/undone.ts': ['undone'] },
    half: { 'src/half.ts': ['half'], 'src/main.ts': ['main'] },
    beside: { 'src/half.ts': ['beside'] },
    importer: { 'src/importer.ts': ['importer'] },
    ...(behind ? {} : { 'main-new': {}, bumped: {} }),
  };
  const writeRecord = (root: string, at: string) =>
    writeTestCoverage(testCoverageFile(root, SUITE), recordOfRun(root, at, Object.entries(entered)
      .map(([name, files]) => ({ test: { file: testOf(name), complete: true, preconditions: [] }, entered: files }))));
  const asking = onBranch ? await cloneOf(home, origin) : undefined;
  if (asking === undefined) {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
    await writeRecord(ci, left);
    await publishTo(home, ci, left, PUSH, 'mainline main', Object.keys(entered).map(testOf).sort());
  } else {
    await git(asking, 'checkout', '--quiet', '-b', 'mine');
    const ran = await commit(asking, 'edited, then run', {
      'src/same.ts': sourceOf('same', 1), 'src/undone.ts': sourceOf('undone', 1), 'src/half.ts': halves(1, 0, 0),
    });
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'asking-cache'));
    await writeRecord(asking, ran);
  }

  if (behind) {
    await commit(ci, 'main moves on', {
      'src/main.ts': sourceOf('main', 1),
      'src/bridge.ts': bridge(true),
      'src/importer.ts': importer(1),
      'src/half.ts': halves(onBranch ? 0 : 1, 0, 1),
      [testOf('main-new')]: "it('runs', () => {});\n", [testOf('bumped')]: BUMPED,
      ...(onBranch ? {} : { 'src/same.ts': sourceOf('same', 1) }),
      ...(mainSetup ? { [SETUP]: 'globalThis.ready = 1;\n' } : {}),
    });
    await git(ci, 'push', '--quiet', 'origin', 'main');
  }

  const root = asking ?? await cloneOf(home, origin);
  if (asking !== undefined) {
    await git(root, 'fetch', '--quiet', 'origin');
    await git(root, '-c', 'user.name=Dev', '-c', 'user.email=dev@example.test', 'merge', '--quiet', '--no-edit', 'origin/main');
  } else if (place === 'branch') await git(root, 'checkout', '--quiet', '-b', 'mine');
  if (place === 'branch') {
    await commit(root, 'mine', {
      'src/mine.ts': sourceOf('mine', 1),
      'src/half.ts': halves(0, 1, behind ? 1 : 0),
      'package-lock.json': npmLock('1.4.0'),
      [testOf('new')]: "it('runs', () => {});\n",
      ...(record === 'behind' ? { 'src/same.ts': sourceOf('same', 0) } : {}),
      ...(onBranch ? { 'src/undone.ts': sourceOf('undone', 0) } : {}),
      ...(setup === 'branch' ? { [SETUP]: 'globalThis.ready = 2;\n' } : {}),
      ...(setup === 'put back' ? { [SETUP]: 'globalThis.ready = 0;\n' } : {}),
    });
  }
  if (place === 'main') {
    // The mainline's nightly run on a host that says nothing of itself, over a file its own build wrote.
    for (const name of [...Object.keys(PUSH), 'GITHUB_HEAD_REF']) vi.stubEnv(name, undefined);
    await git(root, 'checkout', '--quiet', '--detach');
    await writeFile(join(root, 'generated.txt'), 'built\n');
  }
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'asking-cache'));
  await updateSourceIndex(root);
  const { skip, reading } = await selectSuite({ root, ...SUITE });

  const tests = ['mine', 'main', 'both', 'bridged', 'clear', 'same', 'mixed', 'undone', 'half', 'main-new', 'bumped', 'beside', 'importer', ...(place === 'branch' ? ['new'] : [])];
  const mainline = new Set([...reading.mainline ?? [], ...reading.added ?? []]);
  return {
    run: distinct(tests.filter((name) => !skip.has(testOf(name)))),
    left: distinct(tests.filter((name) => mainline.has(testOf(name)))),
  };
});
