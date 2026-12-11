// Probe E-S-12 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-12.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-12.test.ts
// Passes on the unedited source; fails with edit E-S-12 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-12: snapshot strategy, historyLimit 0 keeps no history', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo({ strategy: 'snapshot', historyLimit: 0 }));

  store.trigger.inc();
  store.trigger.undo();
  expect(store.getSnapshot().context.count).toBe(1);
});
