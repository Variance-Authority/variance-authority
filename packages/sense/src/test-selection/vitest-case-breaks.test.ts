import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { on, type Task, vitestCaseBreaks } from './__fixtures__/vitest-case-breaks.js';

/** The seam as the runner loads it: built, because it `require`s the switch by the name the build gives it. */
const vitestSeam = createRequire(import.meta.url)('../../dist/test-selection/vitest-case-breaks.cjs') as typeof import('./vitest-case-breaks.cjs');

const { planned, lines, cleared } = vitestCaseBreaks(vitestSeam);

describe('caseBreaks', () => {
  it('is nothing without a plan', () => {
    expect(vitestSeam.caseBreaks({})).toBeUndefined();
  });

  it('repeats a planned case once per break and once to close on, names a concurrent case and an unplanned one to skip, and says how many it planned', async () => {
    const tests: Task[] = [{ type: 'test', name: 'one' }, { type: 'test', name: 'two', concurrent: true }, { type: 'test', name: 'three' }];
    const hooks = await planned({ one: [0, 1], two: [0] }, tests);

    expect(tests.map(({ repeats }) => repeats)).toEqual([3, undefined, undefined]);
    expect(hooks.unplanned).toEqual([['two', 'three']]);
    expect(await lines()).toEqual([{ planned: 1 }]);
  });

  it('names a sequential case to skip when a suite it sits in runs at once beside another', async () => {
    const hooks = await planned({ one: [0] }, [{ type: 'suite', name: 'side', concurrent: true, tasks: [{ type: 'test', name: 'one' }] }]);

    expect(hooks.unplanned).toEqual([['one']]);
  });

  it('names a case the project retries to skip, since a retry runs the attempt again under the next break', async () => {
    const tests: Task[] = [{ type: 'test', name: 'one', retry: 2 }, { type: 'test', name: 'two', retry: { count: 1 } }, { type: 'test', name: 'three', retry: { count: 0 } }];
    const hooks = await planned({ one: [0], two: [0], three: [0] }, tests);

    expect(tests.map(({ repeats }) => repeats)).toEqual([undefined, undefined, 2]);
    expect(hooks.unplanned).toEqual([['one', 'two']]);
  });

  it('says it planned nothing when every case of the file runs at once', async () => {
    await planned({ one: [0] }, [{ type: 'test', name: 'one', concurrent: true }]);

    expect(await lines()).toEqual([{ planned: 0 }]);
  });

  it('runs a case clean, then once with each break its clean attempt reached on alone, then clean again, says how each ended, and leaves a break\'s failure out of the result', async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0, 1, 2] }, [test]);
    // Reached as the module loads, before any attempt.
    expect(on(2)).toBe(false);

    hooks.begin(test, { retry: 0, repeats: 0 });
    expect([on(0), on(1)]).toEqual([false, false]);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    hooks.begin(test, { retry: 0, repeats: 1 });
    const reached = [on(0), on(1)];
    test.result = { state: 'fail', errors: [{ message: 'broke', stack: 'at a.test.ts:3' }] };
    hooks.end(test, { repeats: 1 });
    const kept = { ...test.result };

    hooks.begin(test, { retry: 0, repeats: 2 });
    on(0);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 2 });

    // The third break was never reached clean, so the case closes clean at once, and its last attempt runs nothing.
    hooks.begin(test, { retry: 0, repeats: 3 });
    expect(hooks.vacant()).toBe(false);
    const closing = [on(0), on(1)];
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 3 });
    hooks.begin(test, { retry: 0, repeats: 4 });
    expect(hooks.vacant()).toBe(true);
    hooks.end(test, { repeats: 4 });

    expect(reached).toEqual([true, false]);
    expect(closing).toEqual([false, false]);
    expect(kept).toEqual({ state: 'pass', errors: undefined });
    expect(await lines()).toEqual([
      { planned: 1 },
      { outside: 2 },
      { name: 'one', repeat: 0, hit: [0, 1], failed: false },
      { name: 'one', repeat: 1, break: 0, begun: true },
      { name: 'one', repeat: 1, break: 0, reached: true, failed: true, message: 'broke', stack: 'at a.test.ts:3' },
      { name: 'one', repeat: 2, break: 1, begun: true },
      { name: 'one', repeat: 2, break: 1, reached: false, failed: false },
      { name: 'one', repeat: 3, control: true, hit: [0, 1], failed: false },
    ]);
  });

  it('says a break attempt the test skipped was skipped, and runs the next attempt as the first ran', async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0] }, [test]);
    hooks.begin(test, { retry: 0, repeats: 0 });
    on(0);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });
    hooks.begin(test, { retry: 0, repeats: 1 });
    on(0);
    test.result = { state: 'skip', pending: true, note: 'not here' };
    hooks.end(test, { repeats: 1 });

    expect(test.result).toEqual({ state: 'pass', errors: undefined });
    expect((await lines()).at(-1)).toEqual({ name: 'one', repeat: 1, break: 0, reached: true, failed: false, skipped: true });
  });

  it('tries no break on a case that failed clean', async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0] }, [test]);
    hooks.begin(test, { retry: 0, repeats: 0 });
    on(0);
    test.result = { state: 'fail', errors: [{ message: 'already' }] };
    hooks.end(test, { repeats: 0 });
    hooks.begin(test, { retry: 0, repeats: 1 });

    expect(hooks.vacant()).toBe(true);
  });

  it('closes every eighth break attempt with a clean one, and tries no later break once one of those fails, or the case fails after it ended', async () => {
    const ids = Array.from({ length: 10 }, (_, id) => id);
    const kinds = async (after: 'nothing' | 'fails' | 'late') => {
      const test: Task = { type: 'test', name: 'one' };
      const hooks = await planned({ one: ids }, [test]);
      const fail = (message: string): void => void (test.result = { state: 'fail', errors: [...(test.result?.errors ?? []), { message }] });
      for (let repeats = 0; repeats <= test.repeats!; repeats += 1) {
        hooks.begin(test, { retry: 0, repeats });
        if (!hooks.vacant()) ids.forEach(on);
        test.result ??= { state: 'pass' };
        if (repeats === 9 && after === 'fails') fail('closed otherwise');
        hooks.end(test, { repeats });
        if (repeats === 9 && after === 'late') fail('torn down');
      }
      hooks.finished(test);
      const said = (await lines()) as { control?: true; break?: number; begun?: true; late?: true; hit?: unknown }[];
      await cleared();
      return said.flatMap((line) => (line.late === true ? ['late'] : line.control === true ? ['closed'] : line.begun === true ? [line.break] : line.hit === undefined ? [] : ['clean']));
    };

    const first = ['clean', ...ids.slice(0, 8), 'closed'];
    expect(await kinds('nothing')).toEqual([...first, 8, 9, 'closed']);
    expect(await kinds('fails')).toEqual([...first, 'late']);
    expect(await kinds('late')).toEqual([...first, 'late']);
  });

  it('closes a case of many breaks sixteen times, however many it has', async () => {
    const ids = Array.from({ length: 320 }, (_, id) => id);
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: ids }, [test]);
    for (let repeats = 0; repeats <= test.repeats!; repeats += 1) {
      hooks.begin(test, { retry: 0, repeats });
      if (!hooks.vacant()) ids.forEach(on);
      test.result ??= { state: 'pass' };
      hooks.end(test, { repeats });
    }

    const said = (await lines()) as { control?: true; repeat: number; break?: number; reached?: boolean }[];
    expect(said.filter((line) => line.control === true).map((line) => line.repeat)).toEqual(Array.from({ length: 16 }, (_, at) => (at + 1) * 21));
    expect(said.filter((line) => line.reached !== undefined)).toHaveLength(320);
  });

  it('says a case failed late when it fails after its closing attempt ended, as in the teardown of a hook around it, and nothing when it does not', async () => {
    const ended = async (late: boolean): Promise<unknown[]> => {
      const test: Task = { type: 'test', name: 'one' };
      const hooks = await planned({ one: [0] }, [test]);
      for (const repeats of [0, 1, 2]) {
        hooks.begin(test, { retry: 0, repeats });
        on(0);
        test.result = { state: 'pass' };
        hooks.end(test, { repeats });
      }
      if (late) test.result = { state: 'fail', errors: [{ message: 'torn down' }] };
      hooks.finished(test);
      const said = (await lines()).filter((line) => 'late' in (line as object));
      await cleared();
      return said;
    };

    expect([await ended(true), await ended(false)]).toEqual([[{ name: 'one', late: true }], []]);
  });
});
