// Probe E-S-13 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-13.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-13.test.ts
// Passes on the unedited source; fails with edit E-S-13 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-13: a store event named redo is rejected as reserved', () => {
  expect(() =>
    createStore({
      context: { count: 0 },
      on: { redo: (ctx) => ctx }
    }).with(undoRedo())
  ).toThrow('reserved event type(s): "redo"');
});
