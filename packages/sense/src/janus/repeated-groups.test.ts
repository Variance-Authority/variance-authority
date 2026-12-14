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

/** The switches that `functions` pass in the served `text`, every one of them off. */
function hitsIn(text: string, functions: readonly number[]): number[] {
  const hit = new Set<number>();
  const global = globalThis as Record<symbol, unknown>;
  const key = Symbol.for(caseBreaks.SWITCH);
  const held = Object.getOwnPropertyDescriptor(global, key);
  const on = (id: number) => void hit.add(id);
  reads = 0;
  Object.defineProperty(global, key, { configurable: true, get: () => ((reads += 1), on) });
  try {
    new Function(`${text.replaceAll('export ', '')};${functions.map((at) => `f${at}();`).join('')}`)();
  } finally {
    if (held === undefined) delete global[key];
    else Object.defineProperty(global, key, held);
  }
  return [...hit];
}

/** How many times the last served text `hitsIn` ran read the switch off the global. */
let reads = 0;

/** The text the last pass served for the source. */
let served = '';

/**
 * Ask five breaks of the case `one`, whose run in each pass writes what `says`
 * gives for the breaks it was planned, and goes quiet after it when `stalls`, or
 * is stopped at its whole deadline when `late`.
 * `hits` runs the named functions of the source as the pass serves it, and gives
 * the switches they passed. Gives each break's verdict, the breaks each pass
 * planned, and the breaks left to a run of their own. `shared` is the names the
 * command runs more than one test of, and `entered` the case that entered each function.
 */
async function asked(says: (ids: readonly number[], pass: number, hits: (functions: readonly number[]) => number[]) => { lines: readonly object[]; stalls?: boolean; late?: boolean }, shared: ReadonlySet<string> = new Set(), entered: (at: number) => string = () => 'one') {
  const planned: number[][] = [];
  const run: RepeatRun = async (files, _deadline, { env, signal }) => {
    const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
    planned.push(cases.one!);
    served = Object.values(files)[0]!;
    const { lines, stalls, late = false } = says(cases.one!, planned.length, (functions) => hitsIn(Object.values(files)[0]!, functions));
    appendFileSync(join(out, '1.jsonl'), [{ planned: 1 }, ...lines].map((line) => `${JSON.stringify(line)}\n`).join(''));
    if (stalls === true) await new Promise((stopped) => signal.addEventListener('abort', stopped, { once: true }));
    return { served: { late, unread: [] } };
  };
  const functions = (sourceCut(SOURCE, 'src.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
  const breaks = functions.map((span, at) => ({ path: join(root, 'src.js'), source: SOURCE, span, operator: 'returnsNothing' as const, tests: [entered(at)] }));
  const repeating = repeatedRun(run, await mkdtemp(join(root, 'scratch-')), root, 'a.test.ts', breaks, EXTREME, 1);
  repeating.idle(50);
  const ends = await repeating.judged(new Set(['one']), shared);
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

  it('still sees, in a later pass, a clean attempt that no longer enters a region judged in an earlier one', async () => {
    const { verdicts, planned } = await asked((ids, pass, hits) =>
      pass === 1
        ? { lines: [clean(hits(ALL)), ...tried(0, 1), clean(hits(ALL), true), { name: 'one', repeat: 3, break: 1, begun: true }], stalls: true }
        : { lines: [clean(hits(ALL)), ...ids.flatMap((id, at) => tried(id, at + 1)), clean(hits([1, 2, 3, 4]), true)] },
    );

    expect(planned).toEqual([5, 3]);
    expect(verdicts).toEqual(['failed', undefined, undefined, undefined, undefined]);
  });

  it('still sees, in a later pass, a clean attempt that enters a region only a case judged in an earlier one had entered', async () => {
    const own = [0, 1, 2, 3];
    const two = [clean([4]), ...tried(4, 1), clean([4], true)].map((line) => ({ ...line, name: 'two' }));
    const closingOn = (last: readonly number[]) =>
      asked(
        (ids, pass, hits) =>
          pass === 1
            ? { lines: [...two, clean(hits(own)), { name: 'one', repeat: 1, break: 0, begun: true }], stalls: true }
            : { lines: [clean(hits(own)), ...ids.flatMap((id, at) => tried(id, at + 1)), clean(hits(last), true)] },
        new Set(),
        (at) => (at === 4 ? 'two' : 'one'),
      );

    expect((await closingOn(own)).verdicts.slice(1, 4)).toEqual(['failed', 'failed', 'failed']);
    expect((await closingOn(ALL)).verdicts.slice(1, 4)).toEqual([undefined, undefined, undefined]);
  });

  it('judges no break tried after the last clean attempt of a run that ended there', async () => {
    const { verdicts } = await asked(() => ({ lines: [clean(ALL), ...tried(0, 1), ...tried(1, 2), clean(ALL, true), ...tried(2, 4), ...tried(3, 5)] }));

    expect(verdicts).toEqual(['failed', 'failed', undefined, undefined, undefined]);
  });

  it('judges a group only when the clean attempts on both sides of it took the path the first one took', async () => {
    const between = (middle: object[]) => asked(() => ({ lines: [clean(ALL), ...tried(0, 1), clean(ALL, true), ...tried(1, 3), ...middle, ...tried(2, 5), clean(ALL, true), ...tried(3, 7), clean(ALL, true)] }));

    expect((await between([clean([0, 1], true)])).verdicts).toEqual(['failed', undefined, undefined, 'failed', undefined]);
    // The seam tries no break once a case failed late.
    const late = await asked(() => ({ lines: [clean(ALL), ...tried(0, 1), clean(ALL, true), ...tried(1, 3), clean(ALL, true), { name: 'one', late: true }] }));
    expect(late.verdicts).toEqual(['failed', undefined, undefined, undefined, undefined]);
  });

  it('says nothing for a name the command runs more than one test of, whichever of them the seam repeated, and starts no pass for it', async () => {
    const one = { lines: [clean(ALL), ...tried(0, 1), clean(ALL, true)] };
    expect((await asked(() => one, new Set(['one']))).verdicts[0]).toBeUndefined();
    // Another name's closed groups are kept, also from a run stopped at its whole deadline.
    expect((await asked(() => ({ ...one, late: true }))).verdicts[0]).toBe('failed');

    const quiet = await asked(() => ({ lines: [...one.lines, { name: 'one', repeat: 3, break: 1, begun: true }], stalls: true }), new Set(['one']));
    expect(quiet).toEqual({ verdicts: ALL.map(() => undefined), planned: [5], alone: [1] });
  });

  it('judges no break whose attempt skipped or never came to it, and keeps the rest of its group', async () => {
    const off = (id: number, at: number, how: object) => [{ name: 'one', repeat: at, break: id, begun: true }, { name: 'one', repeat: at, break: id, reached: true, failed: false, ...how }];
    const { verdicts } = await asked(() => ({ lines: [clean(ALL), ...tried(0, 1), ...off(1, 2, { reached: false }), ...off(2, 3, { skipped: true }), ...tried(3, 4), ...off(4, 5, {}), clean(ALL, true)] }));

    expect(verdicts).toEqual(['failed', undefined, undefined, 'failed', 'survived']);
  });

  it('judges nothing of a case that ran twice', async () => {
    const once = [clean(ALL), ...tried(0, 1), clean(ALL, true)];

    expect((await asked(() => ({ lines: [...once, ...once] }))).verdicts).toEqual(ALL.map(() => undefined));
  });
});

describe('the switch the served code asks', () => {
  it('finds a switch installed after the code first passed a break', async () => {
    await asked((ids) => ({ lines: [clean(ids), ...ids.flatMap((id, at) => tried(id, at + 1)), clean(ids, true)] }));
    const key = Symbol.for(caseBreaks.SWITCH);
    const global = globalThis as Record<symbol, unknown>;
    const seen = new Set<number>();
    const call = new Function(`${served.replaceAll('export ', '')};return () => f0();`)() as () => unknown;
    call();
    global[key] = (id: number) => void seen.add(id);
    try {
      call();
    } finally {
      delete global[key];
    }

    expect(seen.size).toBe(1);
  });

  it('leaves the code as written in a process that has no switch', async () => {
    await asked((ids) => ({ lines: [clean(ids), ...ids.flatMap((id, at) => tried(id, at + 1)), clean(ids, true)] }));
    expect([served === SOURCE, globalThis[Symbol.for(caseBreaks.SWITCH) as never]]).toEqual([false, undefined]);

    expect(new Function(`${served.replaceAll('export ', '')};return [f0(), f1(), f2(), f3(), f4()];`)()).toEqual(ALL);
  });

  it('is read off the global once for the module, however many times the code passes a break', async () => {
    let read = 0;
    await asked((ids, pass, hits) => {
      if (pass === 1) {
        hits(Array.from({ length: 50 }, () => 0));
        read = reads;
      }
      return { lines: [clean(ids), ...ids.flatMap((id, at) => tried(id, at + 1)), clean(ids, true)] };
    });

    expect(read).toBe(1);
  });
});
