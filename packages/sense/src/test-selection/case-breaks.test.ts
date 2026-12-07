import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import seam from './case-breaks.cjs';

type Task = { type: string; name: string; tasks?: Task[]; concurrent?: boolean; repeats?: number; filepath?: string; result?: { state?: string; errors?: { message?: unknown; stack?: unknown }[] | undefined } };

const on = (id: number): boolean => (globalThis as unknown as Record<symbol, ((id: number) => boolean) | undefined>)[Symbol.for(seam.SWITCH)]!(id);
let dir: string;

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'variance-case-breaks-')));
});

afterEach(async () => {
  delete (globalThis as unknown as Record<symbol, unknown>)[Symbol.for(seam.SWITCH)];
  await rm(dir, { recursive: true, force: true });
});

/** The hooks for a plan of `cases` over a file in `dir`, and the file's task holding `tests`. */
async function planned(cases: Record<string, number[]>, tests: Task[]) {
  const file = join(dir, 'a.test.ts');
  await writeFile(file, '');
  await writeFile(join(dir, 'plan.json'), JSON.stringify({ file, out: dir, cases }));
  const hooks = seam.caseBreaks({ [seam.PLAN_VARIABLE]: join(dir, 'plan.json') })!;
  hooks.collected([{ type: 'suite', name: '', filepath: file, tasks: tests }], (task) => (task as Task).name);
  return hooks;
}

/** Every line the hooks wrote, in order. */
async function lines(): Promise<unknown[]> {
  const files = (await readdir(dir)).filter((name) => name.endsWith('.jsonl'));
  return (await Promise.all(files.map((name) => readFile(join(dir, name), 'utf8')))).flatMap((text) => text.split('\n').filter(Boolean).map((line) => JSON.parse(line)));
}

describe('caseBreaks', () => {
  it('is nothing without a plan, so the switch stays undefined and served code runs as written', () => {
    expect(seam.caseBreaks({})).toBeUndefined();
    expect((globalThis as unknown as Record<symbol, unknown>)[Symbol.for(seam.SWITCH)]).toBeUndefined();
  });

  it('repeats a planned case once per break, and leaves a concurrent case and an unplanned one as they are', async () => {
    const tests: Task[] = [{ type: 'test', name: 'one' }, { type: 'test', name: 'two', concurrent: true }, { type: 'test', name: 'three' }];
    await planned({ one: [0, 1], two: [0] }, tests);

    expect(tests.map(({ repeats }) => repeats)).toEqual([2, undefined, undefined]);
  });

  it('runs a case clean, then once with each break its clean attempt reached on alone, says how each ended, and leaves a break\'s failure out of the result', async () => {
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

    // The third break was never reached clean, so the last attempt runs nothing.
    hooks.begin(test, { retry: 0, repeats: 3 });
    expect(hooks.vacant()).toBe(true);
    hooks.end(test, { repeats: 3 });

    expect(reached).toEqual([true, false]);
    expect(kept).toEqual({ state: 'pass', errors: undefined });
    expect(await lines()).toEqual([
      { outside: 2 },
      { name: 'one', repeat: 0, hit: [0, 1], failed: false },
      { name: 'one', repeat: 1, break: 0, begun: true },
      { name: 'one', repeat: 1, break: 0, reached: true, failed: true, message: 'broke', stack: 'at a.test.ts:3' },
      { name: 'one', repeat: 2, break: 1, begun: true },
      { name: 'one', repeat: 2, break: 1, reached: false, failed: false },
    ]);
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
});
