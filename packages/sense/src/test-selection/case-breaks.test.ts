import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import seam from './case-breaks.cjs';

const on = (id: number): boolean => (globalThis as unknown as Record<symbol, ((id: number) => boolean) | undefined>)[Symbol.for(seam.SWITCH)]!(id);
let dir: string;

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'variance-case-breaks-')));
});

afterEach(async () => {
  delete (globalThis as unknown as Record<symbol, unknown>)[Symbol.for(seam.SWITCH)];
  await rm(dir, { recursive: true, force: true });
});

/** A plan of one case over a file in `dir`, by the environment that names it. */
async function plan(): Promise<NodeJS.ProcessEnv> {
  const file = join(dir, 'a.test.ts');
  await writeFile(file, '');
  await writeFile(join(dir, 'plan.json'), JSON.stringify({ file, out: dir, cases: { one: [0] } }));
  return { [seam.PLAN_VARIABLE]: join(dir, 'plan.json') };
}

describe('switchboard', () => {
  it('is nothing without a plan, so the switch stays undefined and served code runs as written', () => {
    expect(seam.switchboard({})).toBeUndefined();
    expect((globalThis as unknown as Record<symbol, unknown>)[Symbol.for(seam.SWITCH)]).toBeUndefined();
  });

  it('turns no break on outside an attempt, and names each break reached there once', async () => {
    seam.switchboard(await plan());

    expect([on(0), on(0), on(1)]).toEqual([false, false, false]);
    const files = (await readdir(dir)).filter((name) => name.endsWith('.jsonl'));
    const text = (await Promise.all(files.map((name) => readFile(join(dir, name), 'utf8')))).join('');
    expect(seam.linesOf(text)).toEqual([{ outside: 0 }, { outside: 1 }]);
  });

  it('turns on only the break its attempt names, and says it was reached, while a clean attempt turns none on and holds each it hit', async () => {
    const board = seam.switchboard(await plan())!;
    const hit = new Set<number>();
    board.attempt = { kind: 'clean', hit, errors: 0 };
    expect([on(0), on(1)]).toEqual([false, false]);
    expect([...hit]).toEqual([0, 1]);

    const broken = { kind: 'break' as const, id: 1, reached: false, errors: 0 };
    board.attempt = broken;
    expect(on(0)).toBe(false);
    expect(broken.reached).toBe(false);
    expect(on(1)).toBe(true);
    expect(broken.reached).toBe(true);
  });

  it('gives a second copy of itself in the process the board the first made, so a copy a test imports does not hide the runner\'s switch', async () => {
    const env = await plan();
    const board = seam.switchboard(env);
    vi.resetModules();
    const copy = (await import('./case-breaks.cjs')).default;

    expect(copy.switchboard(env)).toBe(board);
  });

  it('reads back the lines it wrote, and none cut short', () => {
    expect(seam.linesOf('{"outside":1}\n{"name":"one","rep')).toEqual([{ outside: 1 }]);
  });
});

describe('what a seam runs between attempts', () => {
  const planned = (hit: number[]) => ({ name: 'one', breaks: [3, 4], hit: new Set(hit), tried: 0, open: 0 });

  it('tries next only a break the clean attempt reached, closes the group with a control, and then owes nothing', () => {
    const own = planned([3]);
    expect(seam.attemptAfter(own, 2)).toEqual({ kind: 'break', id: 3, reached: false, errors: 2 });
    expect(seam.attemptAfter(own, 2)).toEqual({ kind: 'control', hit: new Set(), errors: 2 });
    expect(seam.attemptAfter(own, 2)).toEqual({ kind: 'vacant' });
  });

  it('writes a clean end as what it hit, settling the case, and a break end with the first thing it threw', () => {
    const own = planned([]);
    const clean = seam.lineOfEnd(own, { kind: 'clean', hit: new Set([3]), errors: 0 }, 0, { failed: true, skipped: false, thrown: undefined });
    expect(clean).toEqual({ name: 'one', repeat: 0, hit: [3], failed: true });
    expect([...own.hit]).toEqual([3]);
    expect(seam.attemptAfter(own, 0)).toEqual({ kind: 'vacant' });

    const thrown = new TypeError('no');
    const broken = seam.lineOfEnd(own, { kind: 'break', id: 3, reached: true, hung: true, errors: 0 }, 1, { failed: true, skipped: true, thrown });
    expect(broken).toEqual({ name: 'one', repeat: 1, break: 3, reached: true, failed: true, skipped: true, hung: true, error: 'TypeError', message: 'no', stack: thrown.stack });
    expect(seam.lineOfEnd(own, { kind: 'vacant' }, 2, { failed: false, skipped: false, thrown: undefined })).toBeUndefined();
  });

  it('asks about the plan\'s file only by its real path, and about no file it cannot resolve', async () => {
    const file = join(dir, 'a.test.ts');
    await writeFile(file, '');
    const asked = { file, out: dir, cases: {}, deadline: { factor: 1, floor: 1 } };
    expect([seam.asks(asked, file), seam.asks(asked, join(dir, 'gone.test.ts')), seam.asks(asked, undefined)]).toEqual([true, false, false]);
  });

  it('stops a break attempt as hung at its deadline, marking it, unless it settles first', async () => {
    const attempt = { kind: 'break' as const, id: 3, reached: false, errors: 0 };
    const stopped = await new Promise<[Error, number]>((done) => seam.stopHung({ factor: 1, floor: 5 }, 0, attempt, (error, after) => done([error, after])));
    expect(stopped[1]).toBe(5);
    expect(stopped[0].message).toMatch(/still running 5 ms into its attempt under a break/);
    expect(attempt).toMatchObject({ hung: true });

    const settled = { kind: 'break' as const, id: 4, reached: false, errors: 0 };
    const stop = vi.fn();
    seam.stopHung({ factor: 1, floor: 5 }, 0, settled, stop)();
    // A later deadline's stop: the one called off would have come first.
    await new Promise((done) => seam.stopHung({ factor: 1, floor: 10 }, 0, { ...settled }, done));
    expect(stop).not.toHaveBeenCalled();
    expect(settled).not.toHaveProperty('hung');
  });

  it('waits on a result only when it is a promise', () => {
    expect([seam.thenable(Promise.resolve()), seam.thenable(null), seam.thenable({})]).toEqual([true, false, false]);
  });

  it('charges running code to the attempt it was started in only once that attempt was stopped as hung', () => {
    const board = {} as Parameters<typeof seam.ownersOf>[0];
    const owner = seam.ownersOf(board);
    const hung = { kind: 'break' as const, id: 3, reached: true, hung: true as const, errors: 0 };
    expect(owner.run(hung, () => board.owner!())).toBe(hung);
    expect(owner.run({ kind: 'break', id: 4, reached: true, errors: 0 }, () => board.owner!())).toBeUndefined();
    expect(board.owner!()).toBeUndefined();
  });
});

describe('askerIn', () => {
  it('asks the switch under a name no binding of the source hides', () => {
    const source = 'function f(__varianceAuthorityBreak) { return BREAK; }';
    const { declared, asking } = seam.askerIn(source);
    const key = Symbol.for(seam.SWITCH);
    const global = globalThis as Record<symbol, unknown>;
    global[key] = (id: number) => id === 3;
    try {
      const f = new Function(`${source.replace('BREAK', asking(3))}\n${declared}\nreturn f;`)() as (own: () => boolean) => boolean;

      expect(f(() => false)).toBe(true);
    } finally {
      delete global[key];
    }
  });
});
