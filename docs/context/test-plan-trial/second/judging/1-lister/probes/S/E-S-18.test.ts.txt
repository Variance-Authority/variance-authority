// Probe E-S-18 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-18.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-18.test.ts
// Passes on the unedited source; fails with edit E-S-18 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-18: event strategy, redo of a transaction redoes the whole group', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo({ getTransactionId: () => 'tx' }));

  store.trigger.inc();
  store.trigger.inc();
  store.trigger.undo();
  expect(store.getSnapshot().context.count).toBe(0);
  store.trigger.redo();
  expect(store.getSnapshot().context.count).toBe(2);
});
