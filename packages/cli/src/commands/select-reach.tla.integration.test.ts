import { vi } from 'vitest';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import { selectSuite } from './select-command.js';
import { changed, fileOf, PIECES, resting, TESTS } from './select-reach.fixture.js';
import { answered, checkouts } from './select-replay.fixture.js';
import cases from './__fixtures__/select-reach.cases.json' with { type: 'json' };

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/SelectionOutsideReach.tla */

const outdated = vi.hoisted(() => ({ because: undefined as string | undefined }));
// A command that reads an old index brings it up to the checkout first. It stays old only where
// that update is refused, and the refusal is all that this replaces.
vi.mock('./source-graph.js', async (original) => {
  const own = await original<typeof import('./source-graph.js')>();
  return { ...own, indexUpToCheckout: async (root: string) => outdated.because ?? own.indexUpToCheckout(root) };
});

const checkout = checkouts(resting);
/** Whether these are named is issue 2973's, so neither the cases nor this reads it. The model requires it. */
const UNSPOKEN = ['otherSuite', 'undeclared', 'recorded'];

replays('$place, record $record, index $index: $change', cases, async ({ record, index, place, change }) => {
  outdated.because = undefined;
  const root = await checkout({ record, index });
  await changed(root, change);
  if (index === 'old') outdated.because = 'the index could not be updated';

  // Moved packages share the lockfile, so only the pieces of this change are looked for.
  const spoken = Object.entries(PIECES).filter(([name]) => change.includes(name) && !UNSPOKEN.includes(name));
  // The local loop's budget cuts what this selects, and that cut is another plan's.
  const reading = await selectSuite({ root, suite: 'unit', ...(place === 'local' ? { local: true } : {}) });
  return answered(reading, TESTS, Object.fromEntries(spoken.map(([name, piece]) => [name, fileOf(piece)])), distinct);
}, 60_000);
