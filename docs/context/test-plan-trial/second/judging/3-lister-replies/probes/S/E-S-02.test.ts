// Probe E-S-02 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-02.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-02.test.ts
// Passes on the unedited source; fails with edit E-S-02 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-02: event strategy, a skipped event after undo clears redo', () => {
  const store = createStore({
    context: { count: 0 },
    on: {
      inc: (ctx) => ({ count: ctx.count + 1 }),
      log: (ctx) => ctx
    }
  }).with(undoRedo({ skipEvent: (event) => event.type === 'log' }));

  store.trigger.inc(); // 1
  store.trigger.undo(); // 0
  store.trigger.log(); // skipped
  store.trigger.redo();
  expect(store.getSnapshot().context.count).toBe(0);
});
