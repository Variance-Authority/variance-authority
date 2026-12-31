import { afterEach, vi } from 'vitest';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/stacked-change.cases.json' with { type: 'json' };
import { SUITE, testOf } from './recorded-checkout.fixture.js';
import { selectSuite } from './select-command.js';
import { RECORDED, stackedCheckout } from './stacked-change.fixture.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/StackedChange.tla */

afterEach(() => {
  vi.unstubAllEnvs();
});

replays('$parents parent(s), main $main, base $base, push $push', cases, async (world) => {
  const root = await stackedCheckout(world);
  const { skip, reading, notes } = await selectSuite({ root, ...SUITE });

  const tests = [...Object.keys(RECORDED), ...(world.parents > 0 ? ['parent-new'] : [])];
  const others = new Set([...reading.mainline ?? [], ...reading.added ?? []]);
  return {
    run: distinct(tests.filter((name) => !skip.has(testOf(name)))),
    left: distinct(tests.filter((name) => others.has(testOf(name)))),
    told: notes.some((note) => note.includes('no commit this checkout shares with origin/parent')),
  };
});
