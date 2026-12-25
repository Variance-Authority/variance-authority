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
  const behind = record === 'behind';

  const recorded = await commit(ci, 'recorded', {
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share', before: [SETUP] } }, share: shareConfig(home).share }),
    [SETUP]: 'globalThis.ready = 0;\n',
    'package-lock.json': npmLock('1.3.0'),
    'src/mine.ts': sourceOf('mine', 0),
    'src/main.ts': sourceOf('main', 0),
    'src/clear.ts': sourceOf('clear', 0),
    'src/bridge.ts': bridge(!behind),
    [testOf('mine')]: testing('mine'),
    [testOf('main')]: testing('main'),
    [testOf('both')]: testing('mine', 'main'),
    [testOf('bridged')]: testing('bridge'),
    [testOf('clear')]: testing('clear'),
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
    ...(behind ? {} : { 'main-new': {}, bumped: {} }),
  };
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
  await writeTestCoverage(testCoverageFile(ci, SUITE), recordOfRun(ci, recorded, Object.entries(entered)
    .map(([name, files]) => ({ test: { file: testOf(name), complete: true, preconditions: [] }, entered: files }))));
  await publishTo(home, ci, recorded, PUSH, 'mainline main', Object.keys(entered).map(testOf).sort());

  if (behind) {
    await commit(ci, 'main moves on', {
      'src/main.ts': sourceOf('main', 1),
      'src/bridge.ts': bridge(true),
      [testOf('main-new')]: "it('runs', () => {});\n", [testOf('bumped')]: BUMPED,
      ...(setup === 'main' ? { [SETUP]: 'globalThis.ready = 1;\n' } : {}),
    });
    await git(ci, 'push', '--quiet', 'origin', 'main');
  }

  const asking = await cloneOf(home, origin);
  if (place === 'branch') {
    await git(asking, 'checkout', '--quiet', '-b', 'mine');
    await commit(asking, 'mine', {
      'src/mine.ts': sourceOf('mine', 1),
      'package-lock.json': npmLock('1.4.0'),
      [testOf('new')]: "it('runs', () => {});\n",
      ...(setup === 'branch' ? { [SETUP]: 'globalThis.ready = 2;\n' } : {}),
    });
  }
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'asking-cache'));
  await updateSourceIndex(asking);
  const { skip, reading } = await selectSuite({ root: asking, ...SUITE });

  const tests = ['mine', 'main', 'both', 'bridged', 'clear', 'main-new', 'bumped', ...(place === 'branch' ? ['new'] : [])];
  const left = new Set([...reading.mainline ?? [], ...reading.added ?? []]);
  return {
    run: distinct(tests.filter((name) => !skip.has(testOf(name)))),
    left: distinct(tests.filter((name) => left.has(testOf(name)))),
  };
});
