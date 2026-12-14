import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import breaks from '../case-breaks.cjs';

export type Task = { type: string; name: string; timeout?: number; tasks?: Task[]; concurrent?: boolean; repeats?: number; retry?: number | { count?: number }; promises?: unknown[] | undefined; filepath?: string; result?: { state?: string; pending?: boolean; note?: string; errors?: { message?: unknown; stack?: unknown }[] | undefined } };

/** What of a runner's case-breaks seam the plan reads: hooks for a plan its variable names, which collect a file's tasks. */
type Seam = { caseBreaks(env: Record<string, string>): { collected(files: unknown[], name: (task: unknown) => string): { unplanned: Iterable<string> }[] } | undefined };

/** Whether break `id` is on, asked as the code under a break asks it. */
export const on = (id: number): boolean => (globalThis as unknown as Record<symbol, ((id: number) => boolean) | undefined>)[Symbol.for(breaks.SWITCH)]!(id);

/** A directory of its own for each test, and the plan and lines `seam`, as the test file loads it, reads and writes there. */
export function vitestCaseBreaks<S extends Seam>(seam: S): {
  planned(cases: Record<string, number[]>, tests: Task[], deadline?: { factor: number; floor: number }): Promise<NonNullable<ReturnType<S['caseBreaks']>> & { unplanned: string[][] }>;
  lines(): Promise<unknown[]>;
  cleared(): Promise<void>;
} {
  let dir: string;

  beforeEach(async () => {
    dir = await realpath(await mkdtemp(join(tmpdir(), 'variance-vitest-case-breaks-')));
  });

  afterEach(async () => {
    delete (globalThis as unknown as Record<symbol, unknown>)[Symbol.for(breaks.SWITCH)];
    await rm(dir, { recursive: true, force: true });
  });

  return {
    /** The hooks for a plan of `cases` over a file in the directory, and the file's task holding `tests`. */
    async planned(cases: Record<string, number[]>, tests: Task[], deadline = { factor: 5, floor: 2_000 }) {
      const file = join(dir, 'a.test.ts');
      await writeFile(file, '');
      await writeFile(join(dir, 'plan.json'), JSON.stringify({ file, out: dir, cases, deadline }));
      const hooks = seam.caseBreaks({ [breaks.PLAN_VARIABLE]: join(dir, 'plan.json') })! as NonNullable<ReturnType<S['caseBreaks']>>;
      const suite = { type: 'suite', name: '', filepath: file, tasks: tests };
      const shut = hooks.collected([suite], (task) => (task as Task).name);
      return Object.assign(hooks, { unplanned: shut.map(({ unplanned }) => [...unplanned]) });
    },
    /** Every line the hooks wrote, in order. */
    async lines(): Promise<unknown[]> {
      const files = (await readdir(dir)).filter((name) => name.endsWith('.jsonl'));
      return (await Promise.all(files.map((name) => readFile(join(dir, name), 'utf8')))).flatMap((text) => text.split('\n').filter(Boolean).map((line) => JSON.parse(line)));
    },
    /** Drop the lines written so far, so the next plan's lines are read alone. */
    async cleared(): Promise<void> {
      for (const name of await readdir(dir)) if (name.endsWith('.jsonl')) await rm(join(dir, name));
    },
  };
}
