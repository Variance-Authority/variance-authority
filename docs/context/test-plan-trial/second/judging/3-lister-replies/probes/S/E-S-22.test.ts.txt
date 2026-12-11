// Probe E-S-22 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-22.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-22.test.ts
// Passes on the unedited source; fails with edit E-S-22 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-22: event strategy, a same-ID event after a redone group joins it', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo({ getTransactionId: (event) => event.type }));

  store.trigger.inc();
  store.trigger.inc();
  store.trigger.undo(); // 0
  store.trigger.redo(); // 2
  store.trigger.inc(); // 3, same transaction ID
  store.trigger.undo(); // removes the redone group and the new event
  expect(store.getSnapshot().context.count).toBe(0);
});
