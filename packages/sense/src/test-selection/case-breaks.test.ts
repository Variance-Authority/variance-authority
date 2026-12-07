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
