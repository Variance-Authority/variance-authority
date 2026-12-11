// Small test for S26. Place at packages/xstate-store/test/probes-prod.test.ts in a copy of ../xstate and run
//   node_modules/.bin/vitest run --maxWorkers=4 --project @xstate/store packages/xstate-store/test/probes-prod.test.ts
// Must pass on the unedited source and fail with edit S26 in.
import { createStore } from '../src/index.ts';
import { validateSchemas } from '../src/validate.ts';

vi.mock('#is-development', () => ({ default: false }));

it('S26 outside development, a store with no schemas gets no warning', () => {
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    createStore({
      context: { count: 0 },
      on: { inc: (ctx) => ({ count: ctx.count + 1 }) }
    }).with(validateSchemas());
    expect(warnSpy).not.toHaveBeenCalled();
  } finally {
    warnSpy.mockRestore();
  }
});
