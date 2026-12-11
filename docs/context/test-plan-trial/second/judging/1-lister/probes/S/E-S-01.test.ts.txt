// Probe E-S-01 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-01.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-01.test.ts
// Passes on the unedited source; fails with edit E-S-01 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-01: snapshot strategy, a compare-equal event after undo clears redo', () => {
  let treatAsDuplicate = false;
  const store = createStore({
    context: { count: 0 },
    on: {
      inc: (ctx) => ({ count: ctx.count + 1 }),
      noop: (ctx) => ctx
    }
  }).with(
    undoRedo({ strategy: 'snapshot', compare: () => treatAsDuplicate })
  );

  store.trigger.inc(); // 1
  store.trigger.inc(); // 2
  store.trigger.undo(); // 1, redo available
  treatAsDuplicate = true;
  store.trigger.noop(); // compare says duplicate
  store.trigger.redo(); // redo was cleared: nothing happens
  expect(store.getSnapshot().context.count).toBe(1);
});
