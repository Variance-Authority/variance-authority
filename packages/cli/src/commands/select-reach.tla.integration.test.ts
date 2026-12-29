import { vi } from 'vitest';
import { replays } from '../../../../tools/tla-replay.js';
import { selectSuite } from './select-command.js';
import { changed, fileOf, PIECES, resting, TESTS } from './select-reach.fixture.js';
import { answered, checkouts, holdIndex } from './select-replay.fixture.js';
import cases from './__fixtures__/select-reach.cases.json' with { type: 'json' };

// The fixtures have no mainline, which a CI run refuses to do without.
vi.mock('ci-info', () => ({ isCI: false }));

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/SelectionOutsideReach.tla */

const checkout = checkouts(resting);
/** Whether these are named is issue 2973's, so neither the cases nor this reads it. The model requires it. */
const UNSPOKEN = ['otherSuite', 'undeclared', 'recorded'];

replays('record $record, index $index: $change', cases, async ({ record, index, change }) => {
  const root = await checkout({ record, index });
  await changed(root, change);
  if (index === 'old') await holdIndex(root);

  // Moved packages share the lockfile, so only the pieces of this change are looked for.
  const spoken = Object.entries(PIECES).filter(([name]) => change.includes(name) && !UNSPOKEN.includes(name)
      // With no record every changed file is asked of the imports, which hold this one.
      && !(record === 'none' && name === 'givenLib'));
  const reading = await selectSuite({ root, suite: 'unit' });
  return answered(reading, TESTS, Object.fromEntries(spoken.map(([name, piece]) => [name, fileOf(piece)])));
}, 60_000);
