import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sourceCut } from '../test-selection/coverage-rows.js';
import caseBreaks from '../test-selection/case-breaks.cjs';
import { EXTREME } from './extreme-policy.js';
import { fineSites } from './fine-break.js';
import { repeatedRun, type RepeatRun } from './repeated.js';

// How `watch` answers here: as written, by throwing, or with a watcher that only errs.
const watching = vi.hoisted(() => ({ as: 'written' as 'written' | 'throws' | 'errs' }));
vi.mock('node:fs', async (actual) => {
  const fs = await actual<typeof import('node:fs')>();
  return {
    ...fs,
    watch: (...args: Parameters<typeof fs.watch>) => {
      if (watching.as === 'written') return fs.watch(...args);
      if (watching.as === 'throws') throw new Error('no watcher here');
      const erring = Object.assign(new EventEmitter(), { close: () => undefined });
      setImmediate(() => erring.emit('error', new Error('the watcher failed')));
      return erring;
    },
  };
});

const SOURCE = ['export function one() {', '  return 1;', '}', 'export function two() {', '  return 2;', '}', ''].join('\n');

let root: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'variance-repeated-')));
  await writeFile(join(root, 'a.test.ts'), '');
});

afterEach(async () => {
  watching.as = 'written';
  await rm(root, { recursive: true, force: true });
});

/** A break of each function of the file, the first entered by the case `one`, the second by `two`. */
function breaks() {
  const functions = (sourceCut(SOURCE, 'src.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
  return functions.map((span, at) => ({ path: join(root, 'src.js'), source: SOURCE, span, operator: 'returnsNothing' as const, tests: [at === 0 ? 'one' : 'two'] }));
}

/** A runner that counts its runs and, as a seam would, says it planned `planned` cases. */
function runner(planned: number | undefined): { run: RepeatRun; runs: () => number } {
  let runs = 0;
  const run: RepeatRun = async (_files, _deadline, { env }) => {
    runs += 1;
    if (planned !== undefined) {
      const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
      appendFileSync(join(out, `${runs}.jsonl`), `${JSON.stringify({ planned })}\n`);
    }
    return { served: { late: false, unread: [] } };
  };
  return { run, runs: () => runs };
}

describe('repeatedRun', () => {
  it('starts the rest of the split once the first run says what it planned, nothing included, and says its runner has the seam, since the cases it declined may not be the others\' kind', async () => {
    for (const planned of [1, 0]) {
      const { run, runs } = runner(planned);
      const repeating = repeatedRun(run, join(root, `scratch-${planned}`), root, 'a.test.ts', breaks(), EXTREME, 4);

      expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
      expect([runs(), repeating.seamed()]).toEqual([2, true]);
    }
  });

  it('runs once when the runner says nothing, says its runner has no seam, and leaves every break to a run of its own', async () => {
    const { run, runs } = runner(undefined);
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 4);

    expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
    expect([runs(), repeating.seamed()]).toEqual([1, false]);
  });

  it('says nothing of the seam when the run ends served nothing or is stopped quiet before its seam could say what it planned', async () => {
    const unserved: RepeatRun = async () => ({ served: undefined });
    const quiet: RepeatRun = async (_files, _deadline, { signal }) => {
      await new Promise((stopped) => signal.addEventListener('abort', stopped, { once: true }));
      return { served: { late: false, unread: [] } };
    };
    const seamOf = async (run: RepeatRun, dir: string) => {
      const repeating = repeatedRun(run, join(root, dir), root, 'a.test.ts', breaks(), EXTREME, 4);
      repeating.idle(50);
      await repeating.judged(new Set(['one', 'two']));
      return repeating.seamed();
    };

    expect([await seamOf(unserved, 'unserved'), await seamOf(quiet, 'quiet')]).toEqual([undefined, undefined]);
  });

  it('starts the rest of the split once the first run ends when no watcher can be had, or the one it has fails, and judges as with one', async () => {
    for (const as of ['throws', 'errs'] as const) {
      watching.as = as;
      const { run, runs } = runner(1);
      const repeating = repeatedRun(run, join(root, `scratch-${as}`), root, 'a.test.ts', breaks(), EXTREME, 4);

      expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
      expect(runs()).toBe(2);
    }
  });

  it('keeps no quiet deadline when no watcher can be had, or the one it has fails, so a run it hears nothing from is not stopped as quiet', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      for (const as of ['throws', 'errs'] as const) {
        watching.as = as;
        let release = (): void => undefined;
        let started = (): void => undefined;
        const running = new Promise<void>((done) => (started = done));
        let aborted: boolean | undefined;
        const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
          const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
          appendFileSync(join(out, '1.jsonl'), `${JSON.stringify({ planned: 1 })}\n`);
          await new Promise<void>((done) => {
            release = done;
            started();
          });
          aborted = signal.aborted;
          return { served: { late: false, unread: [] } };
        };
        const repeating = repeatedRun(run, join(root, `scratch-${as}`), root, 'a.test.ts', breaks(), EXTREME, 1);
        repeating.idle(50);
        await running;
        // The watcher's error is heard before the deadline would pass.
        await new Promise((heard) => setImmediate(heard));
        await vi.advanceTimersByTimeAsync(100);
        release();

        expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
        expect(aborted).toBe(false);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops a run the split starts after the quiet deadline is set once it goes quiet, and settles once every run has ended', async () => {
    let runs = 0;
    let stoppedQuiet = false;
    const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
      runs += 1;
      const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
      appendFileSync(join(out, `${runs}.jsonl`), `${JSON.stringify({ planned: 1 })}\n`);
      // The first run ends; the second ends only once it is stopped.
      if (runs > 1) await new Promise((stopped) => signal.addEventListener('abort', stopped, { once: true }));
      stoppedQuiet ||= runs > 1;
      return { served: { late: false, unread: [] } };
    };
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 4);
    repeating.idle(50);

    expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
    expect([runs, stoppedQuiet]).toEqual([2, true]);
    await expect(repeating.stop()).resolves.toBeUndefined();
  });

  it('leaves a case\'s breaks to runs of their own when it failed after its closing attempt ended, and judges them when it did not', async () => {
    const judged = async (late: boolean) => {
      const run: RepeatRun = async (_files, _deadline, { env }) => {
        const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
        const said = [
          { planned: 1 },
          { name: 'one', repeat: 0, hit: [0], failed: false },
          { name: 'one', repeat: 1, break: 0, begun: true },
          { name: 'one', repeat: 1, break: 0, reached: true, failed: true, message: 'broke' },
          { name: 'one', repeat: 2, control: true, hit: [0], failed: false },
          ...(late ? [{ name: 'one', late: true }] : []),
        ];
        appendFileSync(join(out, '1.jsonl'), said.map((line) => `${JSON.stringify(line)}\n`).join(''));
        return { served: { late: false, unread: [] } };
      };
      return (await repeatedRun(run, join(root, `scratch-${late}`), root, 'a.test.ts', breaks(), EXTREME, 1).judged(new Set(['one'])))[0];
    };

    expect(await judged(true)).toBeUndefined();
    expect((await judged(false))?.get('one')?.verdict).toBe('failed');
  });

  it('gives a break the verdicts of the tests the runs judged when another test of it failed after its closing attempt, fine or region alike, a fine one proven and a region\'s failed by the same stop, leaving the caller to say which waits for a run of its own', async () => {
    const [region] = breaks();
    const fine = { ...region!, span: fineSites('src.js', SOURCE, region!.span, [region!.span])[0]!, operator: 'bumped' as const };
    const judged = async (each: NonNullable<typeof region> | typeof fine) => {
      const run: RepeatRun = async (_files, _deadline, { env }) => {
        const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
        const said = ['one', 'two'].flatMap((name) => [
          { name, repeat: 0, hit: [0], failed: false },
          { name, repeat: 1, break: 0, begun: true },
          { name, repeat: 1, break: 0, reached: true, failed: true, message: 'broke', error: 'AssertionError' },
          { name, repeat: 2, control: true, hit: [0], failed: false },
        ]);
        appendFileSync(join(out, '1.jsonl'), [{ planned: 2 }, ...said, { name: 'two', late: true }].map((line) => `${JSON.stringify(line)}\n`).join(''));
        return { served: { late: false, unread: [] } };
      };
      const ends = await repeatedRun(run, join(root, `scratch-${each.operator}`), root, 'a.test.ts', [{ ...each, tests: ['one', 'two'] }], EXTREME, 1).judged(new Set(['one', 'two']));
      return ends[0] === undefined ? undefined : Object.fromEntries([...ends[0]].map(([name, end]) => [name, end.verdict]));
    };

    expect([await judged(fine), await judged(region!)]).toEqual([{ one: 'proven' }, { one: 'failed' }]);
  });

  it('hands the seam a deadline scaled from each test\'s own clean attempt, so a 1 s test may take 2 s but not 5 s, and a few-ms test is stopped well before 2 s, and calls hung the test whose break attempt the seam stopped at it, while another test of the break keeps its verdict', async () => {
    let deadline: unknown;
    const run: RepeatRun = async (_files, _deadline, { env }) => {
      const plan = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; deadline: unknown };
      deadline = plan.deadline;
      const said = ['one', 'two'].flatMap((name, at) => [
        { name, repeat: 0, hit: [0], failed: false },
        { name, repeat: 1, break: 0, begun: true },
        { name, repeat: 1, break: 0, reached: true, failed: true, message: at === 0 ? 'still running' : 'broke', ...(at === 0 ? { hung: true } : {}) },
        { name, repeat: 2, control: true, hit: [0], failed: false },
      ]);
      appendFileSync(join(plan.out, '1.jsonl'), [{ planned: 2 }, ...said].map((line) => `${JSON.stringify(line)}\n`).join(''));
      return { served: { late: false, unread: [] } };
    };
    const shared = breaks().map((each) => ({ ...each, tests: ['one', 'two'] }));
    const ends = await repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', shared, EXTREME, 1).judged(new Set(['one', 'two']));

    const after = (took: number) => caseBreaks.deadlineAfter(deadline as Parameters<typeof caseBreaks.deadlineAfter>[0], took);
    expect([ends[0]?.get('one')?.verdict, ends[0]?.get('two')?.verdict]).toEqual(['hung', 'failed']);
    expect([after(1_000) > 2_000, after(1_000) < 5_000, after(3) <= 250]).toEqual([true, true, true]);
  });

  it("ends a run's wait for the runner once its seam says the wait is over, though the attempt held behind it is the closing clean one, which says no begin", async () => {
    let lasted = 0;
    const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
      const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
      const ids = cases.one!;
      const write = (lines: object[]) => appendFileSync(join(out, '1.jsonl'), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
      const began = performance.now();
      const stopped = new Promise((stop) => signal.addEventListener('abort', stop, { once: true }));
      write([{ planned: 1 }, { name: 'one', repeat: 0, hit: ids, failed: false }, { name: 'one', repeat: 1, break: ids[0], begun: true }]);
      write([{ name: 'one', waits: 5000 }, { name: 'one', repeat: 1, break: ids[0], reached: true, failed: true, hung: true }]);
      // The runner let the case go on long before its limit, and its closing clean attempt then hangs.
      write([{ name: 'one', waits: 0 }]);
      await stopped;
      lasted = performance.now() - began;
      return { served: { late: false, unread: [] } };
    };
    const one = breaks().slice(0, 1).map((each) => ({ ...each, tests: ['one'] }));
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', one, EXTREME, 1);
    repeating.idle(50);
    await repeating.judged(new Set(['one']));
    expect(lasted).toBeLessThan(5000);
  });

  it('keeps a run going past its quiet deadline for as long as its seam says it waits out the runner', async () => {
    let lasted = 0;
    const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
      const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
      const ids = cases.one!;
      const write = (lines: object[]) => appendFileSync(join(out, '1.jsonl'), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
      const began = performance.now();
      const stopped = new Promise((stop) => signal.addEventListener('abort', stop, { once: true }));
      write([{ planned: 1 }, { name: 'one', repeat: 0, hit: ids, failed: false }, { name: 'one', repeat: 1, break: ids[0], begun: true }]);
      write([{ name: 'one', waits: 300 }, { name: 'one', repeat: 1, break: ids[0], reached: true, failed: true, hung: true }]);
      // Silent from here: the quiet deadline is the only thing that ends the run, and it waits out the 300 ms the seam said first.
      await stopped;
      lasted = performance.now() - began;
      return { served: { late: false, unread: [] } };
    };
    const both = breaks().map((each) => ({ ...each, tests: ['one'] }));
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', both, EXTREME, 1);
    repeating.idle(50);
    await repeating.judged(new Set(['one']));
    expect(lasted).toBeGreaterThanOrEqual(300);
  });

  it('names the break a case went quiet under after another break ran as hung, for a run of its own, and judges the case\'s other breaks in another pass without it', async () => {
    let passes = 0;
    const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
      passes += 1;
      const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
      const ids = cases.one!;
      const write = (lines: object[]) => appendFileSync(join(out, `${passes}.jsonl`), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
      write([{ planned: 1 }, { name: 'one', repeat: 0, hit: ids, failed: false }, { name: 'one', repeat: 1, break: ids[0], begun: true }]);
      write([{ name: 'one', repeat: 1, break: ids[0], reached: true, failed: true, message: 'broke' }]);
      // The first pass hangs on its second break, so neither is judged; the second pass is given the first alone.
      if (passes === 1) {
        write([{ name: 'one', repeat: 2, break: ids[1], begun: true }]);
        await new Promise((stopped) => signal.addEventListener('abort', stopped, { once: true }));
      } else write([{ name: 'one', repeat: 2, control: true, hit: ids, failed: false }]);
      return { served: { late: false, unread: [] } };
    };
    const both = breaks().map((each) => ({ ...each, tests: ['one'] }));
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', both, EXTREME, 1);
    repeating.idle(50);
    const ends = await repeating.judged(new Set(['one']));

    expect([ends[0]?.get('one')?.verdict, ends[1], [...repeating.alone()], passes]).toEqual(['failed', undefined, [1], 2]);
  });

  it('judges in another pass the breaks of a case a quiet run never began, beside the case it hung on', async () => {
    let passes = 0;
    const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
      passes += 1;
      const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
      const write = (lines: object[]) => appendFileSync(join(out, `${passes}.jsonl`), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
      // The first pass hangs on `one`'s break before `two` begins; the second is given `two` alone.
      if (passes === 1) {
        write([{ planned: 2 }, { name: 'one', repeat: 0, hit: cases.one, failed: false }, { name: 'one', repeat: 1, break: cases.one![0], begun: true }]);
        await new Promise((stopped) => signal.addEventListener('abort', stopped, { once: true }));
      } else {
        const ids = cases.two!;
        write([{ planned: 1 }, { name: 'two', repeat: 0, hit: ids, failed: false }, { name: 'two', repeat: 1, break: ids[0], begun: true }]);
        write([{ name: 'two', repeat: 1, break: ids[0], reached: true, failed: true, message: 'broke' }, { name: 'two', repeat: 2, control: true, hit: ids, failed: false }]);
      }
      return { served: { late: false, unread: [] } };
    };
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 1);
    repeating.idle(50);
    const ends = await repeating.judged(new Set(['one', 'two']));

    expect([ends[0]?.get('one')?.verdict, ends[1]?.get('two')?.verdict, passes]).toEqual(['hung', 'failed', 2]);
  });

  it('leaves the break a run died under to a run of its own, and judges in another pass the breaks of a case it never began', async () => {
    let passes = 0;
    const run: RepeatRun = async (_files, _deadline, { env }) => {
      passes += 1;
      const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
      const write = (lines: object[]) => appendFileSync(join(out, `${passes}.jsonl`), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
      // The first pass exits under `one`'s break before `two` begins, as a worker out of memory does; the second is given `two` alone.
      if (passes === 1) write([{ planned: 2 }, { name: 'one', repeat: 0, hit: cases.one, failed: false }, { name: 'one', repeat: 1, break: cases.one![0], begun: true }]);
      else {
        const ids = cases.two!;
        write([{ planned: 1 }, { name: 'two', repeat: 0, hit: ids, failed: false }, { name: 'two', repeat: 1, break: ids[0], begun: true }]);
        write([{ name: 'two', repeat: 1, break: ids[0], reached: true, failed: true, message: 'broke' }, { name: 'two', repeat: 2, control: true, hit: ids, failed: false }]);
      }
      return { served: { late: false, unread: [] } };
    };
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 1);
    const ends = await repeating.judged(new Set(['one', 'two']));

    expect([ends[0], ends[1]?.get('two')?.verdict, [...repeating.alone()], passes]).toEqual([undefined, 'failed', [0], 2]);
  });

  it('starts no other pass when the run is stopped at its whole deadline under a break it began', async () => {
    let passes = 0;
    const run: RepeatRun = async (_files, _deadline, { env }) => {
      passes += 1;
      const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
      if (cases.one !== undefined) appendFileSync(join(out, '1.jsonl'), [{ planned: 2 }, { name: 'one', repeat: 0, hit: cases.one, failed: false }, { name: 'one', repeat: 1, break: cases.one[0], begun: true }].map((line) => `${JSON.stringify(line)}\n`).join(''));
      return { served: { late: true, unread: [] } };
    };
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 1);
    const ends = await repeating.judged(new Set(['one', 'two']));

    expect([ends[0], ends[1], [...repeating.alone()], passes]).toEqual([undefined, undefined, [], 1]);
  });

  it('starts no other pass when the run ends with every break it began ended', async () => {
    let passes = 0;
    const run: RepeatRun = async (_files, _deadline, { env }) => {
      passes += 1;
      const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
      const lines: object[] = [{ planned: 2 }];
      for (const [name, ids] of Object.entries(cases))
        lines.push({ name, repeat: 0, hit: ids, failed: false }, { name, repeat: 1, break: ids[0], begun: true }, { name, repeat: 1, break: ids[0], reached: true, failed: true, message: 'broke' }, { name, repeat: 2, control: true, hit: ids, failed: false });
      appendFileSync(join(out, '1.jsonl'), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
      return { served: { late: false, unread: [] } };
    };
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 1);
    const ends = await repeating.judged(new Set(['one', 'two']));

    expect([ends[0]?.get('one')?.verdict, ends[1]?.get('two')?.verdict, [...repeating.alone()], passes]).toEqual(['failed', 'failed', [], 1]);
  });

  it('keeps what a quiet pass said of a break\'s other tests, and runs again only the tests of it that said nothing', async () => {
    const again: string[][] = [];
    const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
      const { out, cases } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string; cases: Record<string, number[]> };
      const later = env[caseBreaks.PLAN_VARIABLE]!.includes('pass-1');
      if (later) again.push(Object.keys(cases));
      const lines: object[] = [{ planned: Object.keys(cases).length }];
      for (const [name, ids] of Object.entries(cases)) {
        lines.push({ name, repeat: 0, hit: [0, 1], failed: false });
        ids.forEach((id, at) => lines.push({ name, repeat: at + 1, break: id, begun: true }, ...(id === 1 && !later ? [] : [{ name, repeat: at + 1, break: id, reached: true, failed: true, message: 'broke' }])));
        if (later || !ids.includes(1)) lines.push({ name, repeat: ids.length + 1, control: true, hit: [0, 1], failed: false });
      }
      appendFileSync(join(out, `${Object.keys(cases).join('-')}.jsonl`), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
      // `two` hangs on its second break in the first pass, after its first ended, so the first says nothing of it.
      if (!later && 'two' in cases) await new Promise((stopped) => signal.addEventListener('abort', stopped, { once: true }));
      return { served: { late: false, unread: [] } };
    };
    const [first, second] = breaks();
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', [{ ...first!, tests: ['one', 'two'] }, { ...second!, tests: ['two'] }], EXTREME, 2);
    repeating.idle(50);
    const ends = await repeating.judged(new Set(['one', 'two']));

    expect([ends[0]?.get('one')?.verdict, ends[0]?.get('two')?.verdict, ends[1], [...repeating.alone()], again]).toEqual(['failed', 'failed', undefined, [1], [['two']]]);
  });

  it('starts no other pass when the only break a quiet run left unjudged is the one it hung on', async () => {
    let passes = 0;
    const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
      passes += 1;
      const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
      const said = [{ planned: 1 }, { name: 'one', repeat: 0, hit: [0], failed: false }, { name: 'one', repeat: 1, break: 0, begun: true }];
      appendFileSync(join(out, '1.jsonl'), said.map((line) => `${JSON.stringify(line)}\n`).join(''));
      await new Promise((stopped) => signal.addEventListener('abort', stopped, { once: true }));
      return { served: { late: false, unread: [] } };
    };
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks().slice(0, 1), EXTREME, 1);
    repeating.idle(50);
    const ends = await repeating.judged(new Set(['one']));

    expect([ends[0]?.get('one')?.verdict, passes]).toEqual(['hung', 1]);
  });

  it('reads a fine break as not reached only where the clean attempt entered its function, and leaves the rest to a run of its own', async () => {
    const [region] = breaks();
    const fine = { ...region!, span: fineSites('src.js', SOURCE, region!.span, [region!.span])[0]!, operator: 'bumped' as const };
    const judged = async (hit: readonly number[]) => {
      const run: RepeatRun = async (_files, _deadline, { env }) => {
        const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
        const said = [{ planned: 1 }, { name: 'one', repeat: 0, hit, failed: false }, { name: 'one', repeat: 1, control: true, hit, failed: false }];
        appendFileSync(join(out, '1.jsonl'), said.map((line) => `${JSON.stringify(line)}\n`).join(''));
        return { served: { late: false, unread: [] } };
      };
      const ends = await repeatedRun(run, join(root, `scratch-${hit.length}`), root, 'a.test.ts', [region!, fine], EXTREME, 1).judged(new Set(['one']));
      return ends.map((each) => each?.get('one')?.verdict);
    };

    // Entered nothing of this run's text: the case may have asked a server another run holds.
    expect(await judged([])).toEqual([undefined, undefined]);
    expect(await judged([0])).toEqual([undefined, 'notReached']);
  });

  it('fails as its run failed, when its scratch cannot be made and when the runner throws, and reads nothing from a file of lines it cannot read', async () => {
    const failing: RepeatRun = async () => {
      throw new Error('the runner failed');
    };
    const unread: RepeatRun = async (_files, _deadline, { env }) => {
      const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
      await mkdir(join(out, 'cut.jsonl'));
      return { served: { late: false, unread: [] } };
    };
    await writeFile(join(root, 'file'), '');

    const unmade = repeatedRun(failing, join(root, 'file', 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 4);
    await expect(unmade.judged(new Set(['one']))).rejects.toThrow(/ENOTDIR/);
    await expect(unmade.stop()).resolves.toBeUndefined();
    await expect(repeatedRun(failing, join(root, 'thrown'), root, 'a.test.ts', breaks(), EXTREME, 4).judged(new Set(['one']))).rejects.toThrow('the runner failed');
    expect(await repeatedRun(unread, join(root, 'unread'), root, 'a.test.ts', breaks(), EXTREME, 4).judged(new Set(['one']))).toEqual([undefined, undefined]);
  });
});
