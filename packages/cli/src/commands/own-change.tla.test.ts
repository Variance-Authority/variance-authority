import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { afterEach, vi } from 'vitest';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/own-change.cases.json' with { type: 'json' };
import { PUSH, cloneOf, git } from './mainline-fixture.js';
import { SUITE, commit, firstCheckout, publishRecord, sourceOf, testOf, testing, writeRecord } from './recorded-checkout.fixture.js';
import { DEV } from './select-tested.fixture.js';
import { selectSuite } from './select-command.js';
import { npmLock } from './select-install-fixture.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/OwnChange.tla */

const SETUP = 'test/setup.ts';
const BUMPED = "import pad from 'left-pad';\nit('runs', () => pad(1));\n";
const bridge = (over: boolean) => over
  ? "import { mine } from './mine';\nexport function bridge() {\n  return mine();\n}\n"
  : sourceOf('bridge', 0);
/** A file that imports `mine` and calls it from a function that no test enters. */
const importer = (returned: number) =>
  `import { mine } from './mine';\n${sourceOf('importer', returned)}export const viaMine = () => mine();\n`;
/** One file of three functions: two that a test each enters, and `rest`, which none does. */
const halves = (half: number, rest: number, beside: number) =>
  sourceOf('half', half) + sourceOf('rest', rest) + sourceOf('beside', beside);
/** Two functions of one file, and a caller of the first, or of both. */
const pair = (second: number) => sourceOf('first', 0) + sourceOf('second', second);
const caller = (both: boolean) => both
  ? "import { first, second } from './pair';\nexport function caller() {\n  return first() + second();\n}\n"
  : "import { first } from './pair';\nexport function caller() {\n  return first();\n}\n";
/** The same, where the name was imported already and only the call is new. */
const laterCall = (both: boolean) =>
  `import { first, second } from './pair';\nexport function laterCall() {\n  return first()${both ? ' + second()' : ''};\n}\n`;
/** The same, where `main` made it call a function beside it that calls `second` already. */
const localCall = (both: boolean) =>
  `import { second } from './pair';\nexport function localCall() {\n  return ${both ? 'viaSecond()' : 0};\n}\nexport const viaSecond = () => second();\n`;
/** Two functions of one file: `main` made the first call the second, which the branch edits. */
const within = (inner: number, calls: boolean) =>
  `export function within() {\n  return ${calls ? 'inner()' : 0};\n}\n\n\n\n${sourceOf('inner', inner)}`;

afterEach(() => {
  vi.unstubAllEnvs();
});

replays('on $place with a record $record, where $setup changed the setup', cases, async ({ place, record, setup }) => {
  const behind = record !== 'at the base';
  const onBranch = record === 'on the branch';
  const mainSetup = setup === 'main' || setup === 'put back';

  const { home, origin, ci, first } = await firstCheckout({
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
    'src/pair.ts': pair(0),
    'src/caller.ts': caller(!behind),
    'src/laterCall.ts': laterCall(!behind),
    'src/localCall.ts': localCall(!behind),
    'src/within.ts': within(0, !behind),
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
    [testOf('called')]: testing('caller'),
    [testOf('called-later')]: testing('laterCall'),
    [testOf('called-locally')]: testing('localCall'),
    [testOf('called-within')]: testing('within'),
    ...(behind ? {} : { [testOf('main-new')]: "it('runs', () => {});\n", [testOf('bumped')]: BUMPED }),
  }, [SETUP]);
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
    called: { 'src/caller.ts': ['caller'], 'src/pair.ts': behind ? ['first'] : ['first', 'second'] },
    'called-later': { 'src/laterCall.ts': ['laterCall'], 'src/pair.ts': behind ? ['first'] : ['first', 'second'] },
    'called-locally': { 'src/localCall.ts': behind ? ['localCall'] : ['localCall', 'viaSecond'], 'src/pair.ts': behind ? [] : ['second'] },
    'called-within': { 'src/within.ts': behind ? ['within'] : ['within', 'inner'] },
    ...(behind ? {} : { 'main-new': {}, bumped: {} }),
  };
  const asking = onBranch ? await cloneOf(home, origin) : undefined;
  if (asking === undefined) {
    await publishRecord(home, ci, first, entered);
  } else {
    await git(asking, 'checkout', '--quiet', '-b', 'mine');
    const ran = await commit(asking, 'edited, then run', {
      'src/same.ts': sourceOf('same', 1), 'src/undone.ts': sourceOf('undone', 1), 'src/half.ts': halves(1, 0, 0),
    });
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'asking-cache'));
    await writeRecord(asking, ran, entered);
  }

  if (behind) {
    await commit(ci, 'main moves on', {
      'src/main.ts': sourceOf('main', 1),
      'src/bridge.ts': bridge(true),
      'src/caller.ts': caller(true),
      'src/laterCall.ts': laterCall(true),
      'src/localCall.ts': localCall(true),
      'src/within.ts': within(0, true),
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
    await git(root, ...DEV, 'merge', '--quiet', '--no-edit', 'origin/main');
  } else if (place === 'branch') await git(root, 'checkout', '--quiet', '-b', 'mine');
  if (place === 'branch') {
    await commit(root, 'mine', {
      'src/mine.ts': sourceOf('mine', 1),
      'src/half.ts': halves(0, 1, behind ? 1 : 0),
      'src/pair.ts': pair(1),
      'src/within.ts': within(1, true),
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

  const tests = ['mine', 'main', 'both', 'bridged', 'clear', 'same', 'mixed', 'undone', 'half', 'main-new', 'bumped', 'beside', 'importer', 'called', 'called-later', 'called-locally', 'called-within', ...(place === 'branch' ? ['new'] : [])];
  const mainline = new Set([...reading.mainline ?? [], ...reading.added ?? []]);
  return {
    run: distinct(tests.filter((name) => !skip.has(testOf(name)))),
    left: distinct(tests.filter((name) => mainline.has(testOf(name)))),
  };
});
