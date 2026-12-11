// Probe E-S-09 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-09.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-09.test.ts
// Passes on the unedited source; fails with edit E-S-09 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';
import { persist, isHydrated } from '../src/persist.ts';

it('E-S-09: event strategy after persist, undo keeps persist metadata', () => {
  const storage = {
    getItem: () => null,
    setItem: vi.fn(),
    removeItem: vi.fn()
  };
  const store = createStore({
    context: { count: 0 },
    on: { inc: (context) => ({ count: context.count + 1 }) }
  })
    .with(persist({ name: 'counter', storage }))
    .with(undoRedo());

  store.trigger.inc();
  store.trigger.undo();
  expect(store.getSnapshot().context.count).toBe(0);
  expect(isHydrated(store)).toBe(true);
  store.trigger.redo();
  expect(store.getSnapshot().context.count).toBe(1);
  expect(isHydrated(store)).toBe(true);
});
