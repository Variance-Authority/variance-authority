// Probe E-S-08 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-08.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-08.test.ts
// Passes on the unedited source; fails with edit E-S-08 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-08: event strategy, can.redo() is false with nothing to redo and true after an undo', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo());

  store.trigger.inc();
  expect(store.can.redo()).toBe(false);
  store.trigger.undo();
  expect(store.can.redo()).toBe(true);
});
