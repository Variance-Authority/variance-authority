// Probe E-S-21 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-21.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-21.test.ts
// Passes on the unedited source; fails with edit E-S-21 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-21: snapshot strategy, redo with empty future does nothing', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo({ strategy: 'snapshot' }));

  store.trigger.inc(); // 1
  store.trigger.redo(); // nothing to redo: nothing happens
  store.trigger.undo();
  expect(store.getSnapshot().context.count).toBe(0);
});
