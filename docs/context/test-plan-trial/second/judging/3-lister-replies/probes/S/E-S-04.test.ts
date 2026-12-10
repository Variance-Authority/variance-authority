// Probe E-S-04 (project S, xstate). Copy this file into a work copy of ../xstate at:
//   packages/xstate-store/test/probe-E-S-04.test.ts
// Run from the work copy's root:
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probe-E-S-04.test.ts
// Passes on the unedited source; fails with edit E-S-04 (see parts/S.txt).
import { createStore } from '../src/index.ts';
import { undoRedo } from '../src/undo.ts';

it('E-S-04: snapshot strategy, redo trims past to historyLimit', () => {
  // Not reachable through store events alone, so a crafted snapshot is fed
  // to the extended logic's transition directly.
  const base: any = {
    eventTypes: ['inc'],
    getInitialSnapshot: () => ({
      status: 'active',
      context: { count: 0 },
      output: undefined,
      error: undefined
    }),
    transition: (s: any, e: any) =>
      e.type === 'inc'
        ? [{ ...s, context: { count: s.context.count + 1 } }, []]
        : [s, []]
  };
  const logic: any = (undoRedo({ strategy: 'snapshot', historyLimit: 1 }) as any)(
    base
  );
  const entry = (count: number) => ({
    snapshot: {
      status: 'active',
      context: { count },
      output: undefined,
      error: undefined
    },
    transactionId: undefined
  });
  const crafted = {
    ...logic.getInitialSnapshot(),
    context: { count: 1 },
    past: [entry(0)],
    future: [entry(2)]
  };

  const [next] = logic.transition(crafted, { type: 'redo' });
  expect(next.context.count).toBe(2);
  expect(next.past).toHaveLength(1);
  expect(next.past[0].snapshot.context.count).toBe(1);
});
