import { vi } from 'vitest';
import { replays } from '../../../../tools/tla-replay.js';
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
  return { ...own, indexUpToCheckout: async (...args: Parameters<typeof own.indexUpToCheckout>) => outdated.because ?? own.indexUpToCheckout(...args) };
});

const checkout = checkouts(resting);
/** Whether these are named is issue 2973's, so neither the cases nor this reads it. The model requires it. */
const UNSPOKEN = ['otherSuite', 'undeclared', 'recorded'];

replays('record $record, index $index: $change', cases, async ({ record, index, change }) => {
  outdated.because = undefined;
  const root = await checkout({ record, index });
  await changed(root, change);
  if (index === 'old') outdated.because = 'the index could not be updated';

  // Moved packages share the lockfile, so only the pieces of this change are looked for.
  const spoken = Object.entries(PIECES).filter(([name]) => change.includes(name) && !UNSPOKEN.includes(name));
  const reading = await selectSuite({ root, suite: 'unit' });
  return answered(reading, TESTS, Object.fromEntries(spoken.map(([name, piece]) => [name, fileOf(piece)])));
}, 60_000);
