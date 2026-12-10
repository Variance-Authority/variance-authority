// Probe K-S (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-K-S.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-K-S.test.ts
// Passes on the unedited source; fails with edit K-S (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('K-S: event strategy undo of one event returns to the initial count', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo());

  store.trigger.inc();
  store.trigger.undo();
  expect(store.getSnapshot().context.count).toBe(0);
});
