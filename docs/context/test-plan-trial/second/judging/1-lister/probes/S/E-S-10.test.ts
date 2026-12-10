// Probe E-S-10 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-10.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-10.test.ts
// Passes on the unedited source; fails with edit E-S-10 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-10: snapshot strategy, skipEvent reads the snapshot before the event', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(
    undoRedo({
      strategy: 'snapshot',
      skipEvent: (_event, snapshot) => snapshot.context.count >= 3
    })
  );

  store.trigger.inc(); // 1
  store.trigger.inc(); // 2
  store.trigger.inc(); // 3
  store.trigger.inc(); // 4 (skipped: count was 3 before it)
  store.trigger.undo();
  expect(store.getSnapshot().context.count).toBe(2);
});
