// Probe E-S-15 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-15.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-15.test.ts
// Passes on the unedited source; fails with edit E-S-15 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-15: event strategy, a redone event leaves the redo stack', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo());

  store.trigger.inc();
  store.trigger.undo();
  store.trigger.redo();
  store.trigger.redo(); // nothing left to redo
  expect(store.getSnapshot().context.count).toBe(1);
});
