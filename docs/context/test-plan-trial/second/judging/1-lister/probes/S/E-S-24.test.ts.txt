// Probe E-S-24 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-24.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-24.test.ts
// Passes on the unedited source; fails with edit E-S-24 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

const makeLogic = (): any => ({
  eventTypes: ['finish'],
  getInitialSnapshot: () => ({
    status: 'active',
    context: { count: 0 },
    output: undefined,
    error: undefined
  }),
  transition: (snapshot: any, event: any) =>
    event.type === 'finish'
      ? [{ ...snapshot, status: 'done', output: 42 }, []]
      : [snapshot, []]
});

it('E-S-24: snapshot strategy undo restores status/output', () => {
  const store: any = (createStore(makeLogic()) as any).with(
    undoRedo({ strategy: 'snapshot' } as any)
  );

  store.send({ type: 'finish' });
  expect(store.getSnapshot().status).toBe('done');
  store.send({ type: 'undo' });
  expect(store.getSnapshot().status).toBe('active');
  expect(store.getSnapshot().output).toBeUndefined();
});
