// Probe E-S-20 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-20.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-20.test.ts
// Passes on the unedited source; fails with edit E-S-20 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-20: snapshot strategy, undo with empty history does nothing', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo({ strategy: 'snapshot' }));

  store.trigger.inc(); // 1
  store.trigger.undo(); // 0, past empty, redo available
  store.trigger.undo(); // empty history: nothing happens
  store.trigger.redo();
  expect(store.getSnapshot().context.count).toBe(1);
});
