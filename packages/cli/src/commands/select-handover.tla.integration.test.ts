import { vi } from 'vitest';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import { budgetedSuite } from './select-budget.js';
import { selectSuite } from './select-command.js';
import { changed, handover, PIECES, TESTS } from './select-handover.fixture.js';
import { answered, checkouts } from './select-replay.fixture.js';
import cases from './__fixtures__/select-handover.cases.json' with { type: 'json' };

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/SelectionHandover.tla */

const outdated = vi.hoisted(() => ({ because: undefined as string | undefined }));
// A command that reads an old index brings it up to the checkout first. It stays old only where
// that update is refused, and the refusal is all that this replaces.
vi.mock('./source-graph.js', async (original) => {
  const own = await original<typeof import('./source-graph.js')>();
  return { ...own, indexUpToCheckout: async (root: string) => outdated.because ?? own.indexUpToCheckout(root) };
});

const checkout = checkouts(handover);
const FILES = Object.fromEntries(Object.entries(PIECES).map(([name, { file }]) => [name, file]));
/** The budget covers every test here, so what the local loop leaves is left for its evidence, not its price. */
const AMPLE = 100;

replays('$place, record $record, index $index: $change', cases, async ({ record, index, place, change }) => {
  outdated.because = undefined;
  const root = await checkout({ record, index });
  await changed(root, change);
  if (index === 'old') outdated.because = 'the index could not be updated';

  const suite = { root, suite: 'unit' };
  return answered(place === 'gate'
    ? await selectSuite(suite)
    : await budgetedSuite({ ...suite, local: true, budget: AMPLE }, selectSuite), TESTS, FILES, distinct);
}, 60_000);
