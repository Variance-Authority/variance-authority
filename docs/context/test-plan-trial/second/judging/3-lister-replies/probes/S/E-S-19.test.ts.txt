// Probe E-S-19 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-19.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-19.test.ts
// Passes on the unedited source; fails with edit E-S-19 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-19: snapshot strategy, historyLimit 1 keeps one entry', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo({ strategy: 'snapshot', historyLimit: 1 }));

  store.trigger.inc(); // 1
  store.trigger.inc(); // 2
  store.trigger.undo(); // 1
  store.trigger.undo(); // limit reached: stays 1
  expect(store.getSnapshot().context.count).toBe(1);
});
