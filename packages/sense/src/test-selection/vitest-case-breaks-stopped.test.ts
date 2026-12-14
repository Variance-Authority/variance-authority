import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { on, type Task, vitestCaseBreaks } from './__fixtures__/vitest-case-breaks.js';

/** The seam as the runner loads it: built, because it `require`s the switch by the name the build gives it. */
const vitestSeam = createRequire(import.meta.url)('../../dist/test-selection/vitest-case-breaks.cjs') as typeof import('./vitest-case-breaks.cjs');

const { planned, lines } = vitestCaseBreaks(vitestSeam);

describe('caseBreaks, once it stops an attempt', () => {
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

    // By identity: `toEqual` reads two promises as equal.
    expect(waited).toHaveLength(1);
    expect(waited[0]).toBe(own);
  });

  it('leaves to the attempt open now an assertion recorded by code an attempt that ended on its own left running', async () => {
    const test: Task = { type: 'test', name: 'one' };
    const hooks = await planned({ one: [0, 1] }, [test], { factor: 1, floor: 2_000 });
    hooks.begin(test, { retry: 0, repeats: 0 });
    await hooks.within(test, async () => [on(0), on(1)]);
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 0 });

    const record = (promise: Promise<unknown>): void => void (test.promises ??= []).push(promise);
    let wake = (): void => undefined;
    const woke = new Promise<void>((resolve) => void (wake = resolve));
    const left = Promise.resolve('left');
    hooks.begin(test, { retry: 0, repeats: 1 });
    await hooks.within(test, async () => {
      on(0);
      void woke.then(() => record(left));
    });
    test.result = { state: 'pass' };
    hooks.end(test, { repeats: 1 });

    const own = Promise.resolve('own');
    let waited: unknown[] = [];
    hooks.begin(test, { retry: 0, repeats: 2 });
    await hooks.within(test, async () => {
      record(own);
      wake();
      await woke;
      await Promise.resolve();
      waited = [...(test.promises ?? [])];
    });

    expect(waited).toHaveLength(2);
    expect(waited[0]).toBe(own);
    expect(waited[1]).toBe(left);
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
});
