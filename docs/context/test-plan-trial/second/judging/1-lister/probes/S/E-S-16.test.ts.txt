// Probe E-S-16 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-16.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-16.test.ts
// Passes on the unedited source; fails with edit E-S-16 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-16: snapshot strategy rejects a store event named undo', () => {
  expect(() =>
    createStore({
      context: { count: 0 },
      on: { undo: (ctx) => ctx }
    }).with(undoRedo({ strategy: 'snapshot' }))
  ).toThrow('reserved event type(s): "undo"');
});
