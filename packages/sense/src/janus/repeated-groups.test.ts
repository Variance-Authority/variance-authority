import { appendFileSync } from 'node:fs';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import caseBreaks from '../test-selection/case-breaks.cjs';
import { sourceCut } from '../test-selection/coverage-rows.js';
import { EXTREME } from './extreme-policy.js';
import { repeatedRun, type RepeatRun } from './repeated.js';

const SOURCE = Array.from({ length: 5 }, (_, at) => `export function f${at}() {\n  return ${at};\n}\n`).join('');

let root: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'variance-repeated-groups-')));
  await writeFile(join(root, 'a.test.ts'), '');
});

afterEach(() => rm(root, { recursive: true, force: true }));

const clean = (hit: readonly number[], control = false) => ({ name: 'one', repeat: 0, ...(control ? { control } : {}), hit, failed: false });
const tried = (id: number, at: number) => [
  { name: 'one', repeat: at, break: id, begun: true },
  { name: 'one', repeat: at, break: id, reached: true, failed: true, message: 'broke' },
];

/**
 * Ask five breaks of the case `one`, whose run in each pass writes what `says`
 * gives for the breaks it was planned, and goes quiet after it when `stalls`.
 * Gives each break's verdict, the breaks each pass planned, and the breaks left
 * to a run of their own.
 */
async function asked(says: (ids: readonly number[], pass: number) => { lines: readonly object[]; stalls?: boolean }) {
  const planned: number[][] = [];
  const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
    const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
    planned.push(cases.one!);
    const { lines, stalls } = says(cases.one!, planned.length);
    appendFileSync(join(out, '1.jsonl'), [{ planned: 1 }, ...lines].map((line) => `${JSON.stringify(line)}\n`).join(''));
    if (stalls === true) await new Promise((stopped) => signal.addEventListener('abort', stopped, { once: true }));
    return { served: { late: false, unread: [] } };
  };
  const functions = (sourceCut(SOURCE, 'src.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
  const breaks = functions.map((span) => ({ path: join(root, 'src.js'), source: SOURCE, span, operator: 'returnsNothing' as const, tests: ['one'] }));
  const repeating = repeatedRun(run, await mkdtemp(join(root, 'scratch-')), root, 'a.test.ts', breaks, EXTREME, 1);
  repeating.idle(50);
  const ends = await repeating.judged(new Set(['one']));
  return { verdicts: ends.map((each) => each?.get('one')?.verdict), planned: planned.map((ids) => ids.length), alone: [...repeating.alone()] };
}

const ALL = [0, 1, 2, 3, 4];

describe('a case closed by a clean attempt after each group of its breaks', () => {
  it('keeps the groups a clean attempt closed before the run went quiet, and runs again only the breaks tried after it, without the one it went quiet on', async () => {
    const { verdicts, planned, alone } = await asked((ids, pass) =>
      pass === 1
        ? { lines: [clean(ALL), ...tried(0, 1), ...tried(1, 2), clean(ALL, true), ...tried(2, 4), { name: 'one', repeat: 5, break: 3, begun: true }], stalls: true }
        : { lines: [clean(ids), ...ids.flatMap((id, at) => tried(id, at + 1)), clean(ids, true)] },
    );

    // The second pass plans the third break, whose group never closed, and the fifth, never begun.
    expect([planned, alone]).toEqual([[5, 2], [3]]);
    expect(verdicts).toEqual(['failed', 'failed', 'failed', undefined, 'failed']);
  });

  it('judges no break tried after the last clean attempt of a run that ended there', async () => {
    const { verdicts } = await asked(() => ({ lines: [clean(ALL), ...tried(0, 1), ...tried(1, 2), clean(ALL, true), ...tried(2, 4), ...tried(3, 5)] }));

    expect(verdicts).toEqual(['failed', 'failed', undefined, undefined, undefined]);
  });

  it('judges a group only when the clean attempts on both sides of it took the path the first one took', async () => {
    const between = (middle: object[]) => asked(() => ({ lines: [clean(ALL), ...tried(0, 1), clean(ALL, true), ...tried(1, 3), ...middle, ...tried(2, 5), clean(ALL, true), ...tried(3, 7), clean(ALL, true)] }));

    const judged = ['failed', undefined, undefined, 'failed', undefined];
    expect((await between([clean([0, 1], true)])).verdicts).toEqual(judged);
    expect((await between([clean(ALL, true), { name: 'one', late: true }])).verdicts).toEqual(judged);
  });

  it('judges nothing of a case that ran twice', async () => {
    const once = [clean(ALL), ...tried(0, 1), clean(ALL, true)];

    expect((await asked(() => ({ lines: [...once, ...once] }))).verdicts).toEqual(ALL.map(() => undefined));
  });
});
