import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, vi } from 'vitest';
import { kept } from '@variance-authority/sense/suites';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import { selectSuite } from './select-command.js';
import { changed, fileOf, PIECES, resting, TESTS, type Piece } from './select-reach.fixture.js';
import cases from './__fixtures__/select-reach.cases.json' with { type: 'json' };

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/SelectionOutsideReach.tla */

const outdated = vi.hoisted(() => ({ because: undefined as string | undefined }));
// A command that reads an old index brings it up to the checkout first. It stays old only where
// that update is refused, and the refusal is all that this replaces.
vi.mock('./source-graph.js', async (original) => {
  const own = await original<typeof import('./source-graph.js')>();
  return { ...own, indexUpToCheckout: async (root: string) => outdated.because ?? own.indexUpToCheckout(root) };
});

const cwd = process.cwd();
/** One checkout for each kind of evidence, which every change to it is read in. */
const homes = new Map<string, string>();
afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  outdated.because = undefined;
});
afterAll(async () => {
  for (const home of homes.values()) await rm(home, { recursive: true, force: true });
});

async function checkout(record: string, index: string): Promise<string> {
  const evidence = `${record} ${index}`;
  const made = homes.get(evidence);
  const home = made ?? await realpath(await mkdtemp(join(tmpdir(), 'reach-')));
  homes.set(evidence, home);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
  const root = join(home, 'checkout');
  if (made === undefined) {
    await mkdir(root);
    await resting(root, { record, index });
  }
  process.chdir(root);
  return root;
}

replays('$place, record $record, index $index: $change', cases, async ({ record, index, place, change }) => {
  const root = await checkout(record, index);
  await changed(root, change);
  if (index === 'old') outdated.because = 'the index could not be updated';

  // The local loop's budget cuts what this selects, and that cut is another plan's.
  const reading = await selectSuite({ root, suite: 'unit', ...(place === 'local' ? { local: true } : {}) });

  const tests = Object.entries(TESTS);
  const role = (file: string): string => tests.find(([, path]) => path === file)?.[0] ?? file;
  const unheld = reading.notes.filter((note) => note.startsWith('the source index does not hold'));
  const named = change.filter((name) => {
    const file = fileOf(PIECES[name as Piece]);
    return reading.reading.unread.includes(file) || unheld.some((note) => note.includes(file));
  });
  return {
    everything: reading.declined !== undefined && reading.skip.size === 0,
    runs: distinct(kept(reading, Object.values(TESTS)).map(role)),
    left: distinct([...reading.left ?? []].map(role)),
    named: distinct(named),
  };
}, 60_000);
