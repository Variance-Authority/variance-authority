// Probe E-S-11 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-11.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-11.test.ts
// Passes on the unedited source; fails with edit E-S-11 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-11: snapshot strategy, getTransactionId reads the snapshot before the event', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(
    undoRedo({
      strategy: 'snapshot',
      getTransactionId: (_event, snapshot) =>
        snapshot.context.count < 2 ? 'a' : undefined
    })
  );

  store.trigger.inc(); // before 0 -> 'a'
  store.trigger.inc(); // before 1 -> 'a'
  store.trigger.inc(); // before 2 -> no group
  store.trigger.undo();
  expect(store.getSnapshot().context.count).toBe(2);
  store.trigger.undo(); // undoes group 'a' (both first incs)
  expect(store.getSnapshot().context.count).toBe(0);
});
