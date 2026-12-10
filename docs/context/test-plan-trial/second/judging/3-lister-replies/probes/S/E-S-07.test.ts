// Probe E-S-07 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-07.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-07.test.ts
// Passes on the unedited source; fails with edit E-S-07 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-07: event strategy, can.undo() is false with empty history and true with history', () => {
  const store = createStore({
    context: { count: 0 },
    on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
  }).with(undoRedo());

  expect(store.can.undo()).toBe(false);
  store.trigger.inc();
  expect(store.can.undo()).toBe(true);
});
