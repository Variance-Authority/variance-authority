import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import seam from './case-breaks.cjs';

/** The seam as the runner loads it: built, because it `require`s the switch by the name the build gives it. */
const vitestSeam = createRequire(import.meta.url)('../../dist/test-selection/vitest-case-breaks.cjs') as typeof import('./vitest-case-breaks.cjs');

type Task = { type: string; name: string; timeout?: number; tasks?: Task[]; concurrent?: boolean; repeats?: number; retry?: number | { count?: number }; promises?: unknown[] | undefined; filepath?: string; result?: { state?: string; pending?: boolean; note?: string; errors?: { message?: unknown; stack?: unknown }[] | undefined } };

const on = (id: number): boolean => (globalThis as unknown as Record<symbol, ((id: number) => boolean) | undefined>)[Symbol.for(seam.SWITCH)]!(id);
let dir: string;

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'variance-vitest-case-breaks-')));
});

afterEach(async () => {
  delete (globalThis as unknown as Record<symbol, unknown>)[Symbol.for(seam.SWITCH)];
  await rm(dir, { recursive: true, force: true });
});

/** The hooks for a plan of `cases` over a file in `dir`, and the file's task holding `tests`. */
async function planned(cases: Record<string, number[]>, tests: Task[], deadline = { factor: 5, floor: 2_000 }) {
  const file = join(dir, 'a.test.ts');
  await writeFile(file, '');
  await writeFile(join(dir, 'plan.json'), JSON.stringify({ file, out: dir, cases, deadline }));
  const hooks = vitestSeam.caseBreaks({ [seam.PLAN_VARIABLE]: join(dir, 'plan.json') })!;
  const shut = hooks.collected([{ type: 'suite', name: '', filepath: file, tasks: tests }], (task) => (task as Task).name);
  return Object.assign(hooks, { unplanned: shut.map(({ unplanned }) => [...unplanned]) });
}

/** Every line the hooks wrote, in order. */
async function lines(): Promise<unknown[]> {
  const files = (await readdir(dir)).filter((name) => name.endsWith('.jsonl'));
  return (await Promise.all(files.map((name) => readFile(join(dir, name), 'utf8')))).flatMap((text) => text.split('\n').filter(Boolean).map((line) => JSON.parse(line)));
}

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

  it('stops a break attempt still running past the deadline its clean attempt gives, says it hung, and runs the next attempt', async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0, 1] }, [test], { factor: 1, floor: 20 });
    hooks.begin(test, { retry: 0, repeats: 0 });
    await hooks.within(test, async () => [on(0), on(1)]);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    hooks.begin(test, { retry: 0, repeats: 1 });
    const stopped = await Promise.resolve(hooks.within(test, () => (on(0), new Promise(() => undefined)))).catch((error: Error) => error.message);
    test.result = { state: 'fail', errors: [{ message: stopped }] };
    hooks.end(test, { repeats: 1 });

    hooks.begin(test, { retry: 0, repeats: 2 });
    const next = await hooks.within(test, async () => (on(1), 'ran'));
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 2 });

    expect([stopped, next]).toEqual([expect.stringContaining('20 ms'), 'ran']);
    expect((await lines()).filter((line) => 'reached' in (line as object))).toEqual([
      { name: 'one', repeat: 1, break: 0, reached: true, failed: true, message: stopped, hung: true },
      { name: 'one', repeat: 2, break: 1, reached: true, failed: false },
    ]);
  });

  it("drops the async assertions a break's attempt left as it ends, and keeps those the next attempt had started before it began", async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0, 1] }, [test]);
    hooks.begin(test, { retry: 0, repeats: 0 });
    on(0);
    on(1);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });
    hooks.begin(test, { retry: 0, repeats: 1 });
    test.promises = [new Promise(() => undefined)];
    hooks.end(test, { repeats: 1 });
    const left = test.promises;
    const own = [Promise.resolve()];
    test.promises = own;
    hooks.begin(test, { retry: 0, repeats: 2 });

    expect(left).toEqual([]);
    expect(test.promises).toBe(own);
  });

  it("leaves no rejection unhandled when an assertion a break's attempt left rejects after it ended", async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0] }, [test]);
    hooks.begin(test, { retry: 0, repeats: 0 });
    on(0);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });
    hooks.begin(test, { retry: 0, repeats: 1 });
    const { promise, reject } = Promise.withResolvers<void>();
    test.promises = [promise];
    hooks.end(test, { repeats: 1 });
    const unhandled: unknown[] = [];
    const heard = (reason: unknown): void => void unhandled.push(reason);
    process.on('unhandledRejection', heard);
    reject(new Error('late'));
    await new Promise((resolve) => setImmediate(resolve));
    process.off('unhandledRejection', heard);

    expect(unhandled).toEqual([]);
  });

  it("starts no later attempt of a test until the attempt it stopped has settled, so the runner's own limit on that attempt cannot fail the next one", async () => {
    const test: Task = { type: 'test', name: 'one', timeout: 60 };
    const hooks = await planned({ one: [0, 1] }, [test], { factor: 1, floor: 20 });
    hooks.begin(test, { retry: 0, repeats: 0 });
    await hooks.within(test, async () => [on(0), on(1)]);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    let limited = false;
    let limit = (): void => undefined;
    hooks.begin(test, { retry: 0, repeats: 1 });
    const running = new Promise((_, reject) => void (limit = () => ((limited = true), reject(new Error('Test timed out in 60ms')))));
    const stopped = await Promise.resolve(hooks.within(test, () => (on(0), running))).catch((error: Error) => error.message);
    test.result = { state: 'fail', errors: [{ message: stopped }] };
    hooks.end(test, { repeats: 1 });

    hooks.begin(test, { retry: 0, repeats: 2 });
    const later = hooks.within(test, async () => (on(1), limited));
    const begunWhileHeld = (await lines()).some((line) => 'begun' in (line as object) && (line as { break: number }).break === 1);
    limit();
    const next = await later;
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 2 });

    // The next attempt says it began only once it starts, so a run waiting out the runner's limit is not read as hung on a break that has not run.
    expect([stopped, next, begunWhileHeld, (await lines()).filter((line) => 'begun' in (line as object)).map((line) => (line as { break: number }).break)]).toEqual([expect.stringContaining('20 ms'), true, false, [0, 1]]);
  });

  it("says, as it stops an attempt, how long it waits out the runner's own limit on it, and says no wait for a test the runner sets no limit on", async () => {
    const limited: Task = { type: 'test', name: 'one', timeout: 60 };
    const unlimited: Task = { type: 'test', name: 'two' };
    const hooks = await planned({ one: [0], two: [0] }, [limited, unlimited], { factor: 1, floor: 20 });
    for (const test of [limited, unlimited]) {
      hooks.begin(test, { retry: 0, repeats: 0 });
      await hooks.within(test, async () => on(0));
      test.result = { state: 'pass' };
      hooks.end(test, { repeats: 0 });
      hooks.begin(test, { retry: 0, repeats: 1 });
      await Promise.resolve(hooks.within(test, () => (on(0), new Promise(() => undefined)))).catch(() => undefined);
    }

    // Stopped 20 ms in, under a 60 ms limit: the runner's limit fires 40 ms later, and until then the run writes nothing.
    expect((await lines()).filter((line) => 'waits' in (line as object))).toEqual([{ name: 'one', waits: 40 }]);
  });

  it('says the wait is over once the attempt it stopped settles, though the attempt held behind it is the closing clean one, which says no begin', async () => {
    const test: Task = { type: 'test', name: 'one', timeout: 60 };
    const hooks = await planned({ one: [0] }, [test], { factor: 1, floor: 20 });
    hooks.begin(test, { retry: 0, repeats: 0 });
    await hooks.within(test, async () => on(0));
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    let limit = (): void => undefined;
    hooks.begin(test, { retry: 0, repeats: 1 });
    const running = new Promise((_, reject) => void (limit = () => reject(new Error('Test timed out in 60ms'))));
    await Promise.resolve(hooks.within(test, () => (on(0), running))).catch(() => undefined);
    hooks.begin(test, { retry: 0, repeats: 2 });
    const closing = hooks.within(test, async () => on(0));
    const overWhileHeld = (await lines()).some((line) => (line as { waits?: number }).waits === 0);
    limit();
    await closing;

    expect([overWhileHeld, (await lines()).filter((line) => 'waits' in (line as object))]).toEqual([false, [{ name: 'one', waits: 40 }, { name: 'one', waits: 0 }]]);
  });

  it('says a held attempt has begun before it ends, when the attempt it waited on settles before its test function is called', async () => {
    const test: Task = { type: 'test', name: 'one', timeout: 60 };
    const hooks = await planned({ one: [0, 1] }, [test], { factor: 1, floor: 20 });
    hooks.begin(test, { retry: 0, repeats: 0 });
    await hooks.within(test, async () => [on(0), on(1)]);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    let limit = (): void => undefined;
    hooks.begin(test, { retry: 0, repeats: 1 });
    const running = new Promise((_, reject) => void (limit = () => reject(new Error('Test timed out in 60ms'))));
    const stopped = await Promise.resolve(hooks.within(test, () => (on(0), running))).catch((error: Error) => error.message);
    test.result = { state: 'fail', errors: [{ message: stopped }] };
    hooks.end(test, { repeats: 1 });

    // The stopped attempt settles while the next one's `beforeEach` still runs.
    hooks.begin(test, { retry: 0, repeats: 2 });
    limit();
    await new Promise((resolve) => setImmediate(resolve));
    await hooks.within(test, async () => on(1));
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 2 });

    const said = (await lines()).filter((line) => (line as { break?: number }).break === 1).map((line) => ('begun' in (line as object) ? 'begun' : 'ended'));
    expect(said).toEqual(['begun', 'ended']);
  });

  it('runs nothing of a held attempt the runner gave up on before the attempt it waited on settled', async () => {
    const test: Task = { type: 'test', name: 'one', timeout: 60 };
    const hooks = await planned({ one: [0, 1] }, [test], { factor: 1, floor: 20 });
    hooks.begin(test, { retry: 0, repeats: 0 });
    await hooks.within(test, async () => [on(0), on(1)]);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    let limit = (): void => undefined;
    hooks.begin(test, { retry: 0, repeats: 1 });
    const running = new Promise((_, reject) => void (limit = () => reject(new Error('Test timed out in 60ms'))));
    const stopped = await Promise.resolve(hooks.within(test, () => (on(0), running))).catch((error: Error) => error.message);
    test.result = { state: 'fail', errors: [{ message: stopped }] };
    hooks.end(test, { repeats: 1 });

    let ran = false;
    hooks.begin(test, { retry: 0, repeats: 2 });
    const abandoned = hooks.within(test, async () => void (ran = true));
    test.result = { state: 'fail', errors: [{ message: 'Test timed out in 60ms' }] };
    hooks.end(test, { repeats: 2 });
    hooks.begin(test, { retry: 0, repeats: 3 });
    limit();
    await abandoned;

    expect(ran).toBe(false);
  });

  it('charges the code a stopped attempt still runs to that attempt, under its own break, and not to the attempt open when it runs', async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0, 1] }, [test], { factor: 1, floor: 20 });
    hooks.begin(test, { retry: 0, repeats: 0 });
    await hooks.within(test, async () => [on(0), on(1)]);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    let wake = (): void => undefined;
    const woke = new Promise<void>((resolve) => void (wake = resolve));
    let late: boolean[] = [];
    hooks.begin(test, { retry: 0, repeats: 1 });
    const stopped = await Promise.resolve(
      hooks.within(test, () => {
        on(0);
        return woke.then(() => {
          late = [on(0), on(1)];
          return new Promise(() => undefined);
        });
      }),
    ).catch((error: Error) => error.message);
    test.result = { state: 'fail', errors: [{ message: stopped }] };
    hooks.end(test, { repeats: 1 });

    hooks.begin(test, { retry: 0, repeats: 2 });
    await hooks.within(test, async () => {
      wake();
      await woke;
    });
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 2 });

    expect([late, (await lines()).at(-1)]).toEqual([[true, false], expect.objectContaining({ break: 1, reached: false })]);
  });

  it('keeps out of the attempt open now an assertion a stopped attempt records once it wakes, and keeps that attempt\'s own', async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0, 1] }, [test], { factor: 1, floor: 20 });
    hooks.begin(test, { retry: 0, repeats: 0 });
    await hooks.within(test, async () => [on(0), on(1)]);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    // As Vitest records an async assertion on the test, one list for every attempt.
    const record = (promise: Promise<unknown>): void => void (test.promises ??= []).push(promise);
    let wake = (): void => undefined;
    const woke = new Promise<void>((resolve) => void (wake = resolve));
    const late = Promise.reject(new Error('late'));
    late.catch(() => undefined);
    hooks.begin(test, { retry: 0, repeats: 1 });
    const stopped = await Promise.resolve(
      hooks.within(test, () => {
        on(0);
        return woke.then(() => {
          record(late);
          return new Promise(() => undefined);
        });
      }),
    ).catch((error: Error) => error.message);
    test.result = { state: 'fail', errors: [{ message: stopped }] };
    hooks.end(test, { repeats: 1 });

    const own = Promise.resolve();
    let waited: unknown[] = [];
    hooks.begin(test, { retry: 0, repeats: 2 });
    await hooks.within(test, async () => {
      record(own);
      wake();
      await woke;
      waited = [...(test.promises ?? [])];
    });

    expect(waited).toEqual([own]);
  });

  it('charges the code an attempt that ended on its own left running to the attempt open when it runs', async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0, 1] }, [test], { factor: 1, floor: 20 });
    hooks.begin(test, { retry: 0, repeats: 0 });
    await hooks.within(test, async () => [on(0), on(1)]);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    let wake = (): void => undefined;
    const woke = new Promise<void>((resolve) => void (wake = resolve));
    let late: boolean[] = [];
    hooks.begin(test, { retry: 0, repeats: 1 });
    await hooks.within(test, async () => {
      on(0);
      void woke.then(() => void (late = [on(0), on(1)]));
    });
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 1 });

    hooks.begin(test, { retry: 0, repeats: 2 });
    await hooks.within(test, async () => {
      wake();
      await woke;
    });
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 2 });

    expect([late, (await lines()).at(-1)]).toEqual([[false, true], expect.objectContaining({ break: 1, reached: true })]);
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
      for (const name of await readdir(dir)) if (name.endsWith('.jsonl')) await rm(join(dir, name));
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
      await rm(dir, { recursive: true, force: true });
      dir = await realpath(await mkdtemp(join(tmpdir(), 'variance-vitest-case-breaks-')));
      return said;
    };

    expect([await ended(true), await ended(false)]).toEqual([[{ name: 'one', late: true }], []]);
  });
});
