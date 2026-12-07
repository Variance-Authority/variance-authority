// compass: variance-authority.reach
/**
 * Every break of a test file judged in a few runs, where the runner's seam can
 * repeat a case: each file is served once with all its breaks behind switches
 * (`switchedText`), the cases are split across as many runs as breaks may run
 * at once, and the seam (`case-breaks.cts`) runs each planned case clean, then
 * once per break its clean attempt reached, that switch on alone, then clean
 * again, and says how each attempt ended. A break that attempts cannot judge
 * is left for a run of its own: one reached as its module loads or in a hook
 * outside any attempt, one a clean attempt reached and its break attempt did
 * not, or a skipped one, a case that failed clean or ended its closing attempt
 * otherwise than its first, a run stopped at its whole deadline, or a runner
 * whose seam says nothing.
 */

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { realpathSync, watch } from 'node:fs';
import { join, resolve } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import caseBreaks from '../test-selection/case-breaks.cjs';
import { observedAttempt, recordedAttempt } from '../test-selection/attempts-record.js';
import { switchedText, type BreakOperator, type BrokenSpan } from './break-text.js';
import type { ExtremePolicy, Stop, Verdict } from './extreme-policy.js';

/** One break to try in the run: the file it is made in, its span and how it is broken, and the tests that entered it by their recorded names. */
export interface RepeatedBreak {
  readonly path: string;
  readonly source: string;
  readonly span: BrokenSpan;
  readonly operator: BreakOperator;
  readonly tests: readonly string[];
}

/** What one test did under one break in the run, as a run of its own gives it. */
export type RepeatedVerdict = Verdict | 'hung';

/** A runner that runs the command with files served, extra environment, and a signal that stops it. */
export type RepeatRun = (
  files: Readonly<Record<string, string>>,
  deadline: number,
  extra: { readonly env: Readonly<Record<string, string>>; readonly signal: AbortSignal },
) => Promise<{ readonly served: { readonly late: boolean; readonly unread: readonly string[] } | undefined }>;

/** What one test did under one break, and how it stopped when it noticed it and its attempt says. */
export interface RepeatedEnd {
  readonly verdict: RepeatedVerdict;
  readonly stop?: Stop;
}

/**
 * The run going: `idle` sets how long it may go without a case ending before
 * it is stopped, `stop` stops it, and `judged` waits for it to end and gives
 * each break's verdicts for the tests named, undefined for a break a run of its
 * own must judge.
 */
export interface Repeating {
  idle(milliseconds: number): void;
  stop(): void;
  judged(tests: ReadonlySet<string>): Promise<readonly (ReadonlyMap<string, RepeatedEnd> | undefined)[]>;
}

/** One line the seam writes, as `case-breaks.cts` reads it back. */
type Line = ReturnType<typeof caseBreaks.linesOf>[number];

/** One run of the split: what it said once over, or undefined when it says nothing, and how to set its quiet deadline and stop it. */
interface Shard {
  readonly said: Promise<{ readonly lines: readonly Line[]; readonly idled: boolean } | undefined>;
  idle(milliseconds: number): void;
  stop(): void;
}

/**
 * Start the runs that try every break of `breaks` in `file`'s cases, at most
 * `width` of them, in `scratch`. A break whose switch cannot be made is
 * undefined in `judged` from the start, as is every break the runs say nothing
 * of.
 */
export function repeatedRun(run: RepeatRun, scratch: string, root: string, file: string, breaks: readonly RepeatedBreak[], policy: ExtremePolicy, width: number): Repeating {
  const files = new Map<string, { source: string; ids: number[] }>();
  breaks.forEach(({ path, source }, id) => {
    const held = files.get(path) ?? { source, ids: [] };
    held.ids.push(id);
    files.set(path, held);
  });
  const made = breaks.map(() => false);
  const served: Record<string, string> = {};
  const on = (id: number): string => `globalThis[Symbol.for(${JSON.stringify(caseBreaks.SWITCH)})]?.(${id})`;
  for (const [path, { source, ids }] of files) {
    const switched = switchedText(path, source, ids.map((id) => ({ span: breaks[id]!.span, operator: breaks[id]!.operator, on: on(id) })), policy.thrown);
    switched.made.forEach((each, at) => (made[ids[at]!] = each === true));
    if (switched.made.some((each) => each === true)) served[path] = switched.text;
  }
  const cases = new Map<string, number[]>();
  breaks.forEach(({ tests }, id) => {
    if (made[id]) for (const name of tests) cases.set(name, [...(cases.get(name) ?? []), id]);
  });
  const real = Object.keys(served).length === 0 ? undefined : realpathSync(resolve(root, file));
  const split = real === undefined ? [] : shardsOf(cases, width);
  const shards = split.map((shard, at) => shardRun(run, join(scratch, `breaks-${at}`), { file: real!, cases: Object.fromEntries(shard) }, served, policy));
  return {
    idle: (milliseconds) => shards.forEach((shard) => shard.idle(milliseconds)),
    stop: () => shards.forEach((shard) => shard.stop()),
    judged: async (tests) => {
      const said = await Promise.all(shards.map(({ said: each }) => each));
      const idled = new Set(split.flatMap((shard, at) => (said[at]?.idled === true ? [...shard.keys()] : [])));
      return judge(said.flatMap((each) => each?.lines ?? []), breaks.map((each) => each.tests.filter((name) => tests.has(name))), made, idled, root, policy);
    },
  };
}

/** The cases split into at most `width` parts with as near as may be as many attempts each, the cases with the most breaks placed first. */
function shardsOf(cases: ReadonlyMap<string, readonly number[]>, width: number): Map<string, readonly number[]>[] {
  const shards = Array.from({ length: Math.min(width, cases.size) }, () => ({ cases: new Map<string, readonly number[]>(), attempts: 0 }));
  const heaviest = [...cases].sort(([a, one], [b, other]) => other.length - one.length || codeUnitOrder(a, b));
  for (const [name, ids] of heaviest) {
    const lightest = shards.reduce((least, each) => (each.attempts < least.attempts ? each : least));
    lightest.cases.set(name, ids);
    lightest.attempts += ids.length + 2;
  }
  return shards.map(({ cases: held }) => held);
}

/**
 * One run of the split, in `dir`: it plans `cases` alone, so the seam skips
 * every other test of the file, and is stopped once no case has ended for as
 * long as `idle` says a break may take.
 */
function shardRun(run: RepeatRun, dir: string, plan: { readonly file: string; readonly cases: Readonly<Record<string, readonly number[]>> }, served: Readonly<Record<string, string>>, policy: ExtremePolicy): Shard {
  const out = join(dir, 'lines');
  const planFile = join(dir, 'plan.json');
  const controller = new AbortController();
  let idleFor = Number.POSITIVE_INFINITY;
  let over = false;
  let idled = false;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  // A deadline that names a case that never ended, not a wait for one to settle: each line the seam writes starts it again, and it stops the run. `supervised`'s deadline is the whole run's, fixed as it starts, so it cannot be this one.
  const rearm = (): void => {
    clearTimeout(quiet);
    if (over || !Number.isFinite(idleFor)) return;
    quiet = setTimeout(() => {
      idled = true;
      controller.abort();
    }, idleFor);
  };
  const said = (async () => {
    try {
      await mkdir(out, { recursive: true });
      await writeFile(planFile, JSON.stringify({ ...plan, out }));
      const watcher = watch(out, rearm);
      try {
        rearm();
        const { served: ended } = await run(served, policy.unbrokenDeadline, { env: { [caseBreaks.PLAN_VARIABLE]: planFile }, signal: controller.signal });
        if (ended === undefined || ended.unread.length > 0) return undefined;
        return { lines: await linesIn(out), idled };
      } finally {
        watcher.close();
      }
    } finally {
      over = true;
      clearTimeout(quiet);
    }
  })();
  // Awaited by `judged`; until then a failure here is not unhandled.
  said.catch(() => undefined);
  return {
    said,
    idle: (milliseconds) => {
      idleFor = milliseconds;
      rearm();
    },
    stop: () => {
      over = true;
      clearTimeout(quiet);
      controller.abort();
    },
  };
}

async function linesIn(out: string): Promise<Line[]> {
  const lines: Line[] = [];
  for (const name of await readdir(out).catch(() => [])) lines.push(...caseBreaks.linesOf(await readFile(join(out, name), 'utf8')));
  return lines;
}

/**
 * Each break's verdicts, test by test, or undefined when a run of its own must
 * judge it: some test it names has no attempt that says. A break one test hung
 * on hangs every test of it, as a run of its own that ran to its deadline says,
 * when the run went quiet under it and nothing but the clean attempt ran before.
 */
function judge(lines: readonly Line[], judged: readonly (readonly string[])[], made: readonly boolean[], idled: ReadonlySet<string>, root: string, policy: ExtremePolicy): (ReadonlyMap<string, RepeatedEnd> | undefined)[] {
  const outside = new Set<number>();
  // What a clean attempt hit, or why it says nothing: it failed or skipped, or the case ran twice.
  type Clean = ReadonlySet<number> | 'failed' | 'twice';
  const clean = new Map<string, Clean>();
  const control = new Map<string, Clean>();
  const ended = new Map<string, Extract<Line, { reached: boolean }>>();
  const begun = new Map<string, number>();
  const key = (name: string, id: number): string => `${name}\0${id}`;
  for (const line of lines) {
    if ('outside' in line) outside.add(line.outside);
    else if ('begun' in line) begun.set(key(line.name, line.break), line.repeat);
    else if ('hit' in line) {
      const held = line.control === true ? control : clean;
      held.set(line.name, held.has(line.name) ? 'twice' : line.failed || line.skipped === true ? 'failed' : new Set(line.hit));
    } else ended.set(key(line.name, line.break), line);
  }
  const same = (one: ReadonlySet<number>, other: Clean | undefined): boolean => other instanceof Set && other.size === one.size && [...one].every((id) => other.has(id));
  return judged.map((tests, id) => {
    if (!made[id] || outside.has(id) || tests.length === 0) return undefined;
    const verdicts = new Map<string, RepeatedEnd>();
    for (const name of tests) {
      const own = clean.get(name);
      if (!(own instanceof Set) || !own.has(id)) return undefined;
      const end = ended.get(key(name, id));
      if (end === undefined) {
        // Begun and never ended: hung, when the run went quiet under it as a run of its own would, and no break ran before it.
        if (begun.get(key(name, id)) !== 1 || !idled.has(name)) return undefined;
        return new Map(tests.map((each): [string, RepeatedEnd] => [each, { verdict: 'hung' }]));
      }
      // The break attempt must take the path the clean ones took, and the case must close as it opened.
      if (!end.reached || end.skipped === true || !same(own, control.get(name))) return undefined;
      const last = recordedAttempt(name, observedAttempt(1, 'fail', { message: end.message, stack: end.stack }), root);
      const run = { stopped: end.failed, entered: true, last };
      const verdict = policy.verdict(run);
      const stop = verdict === 'noticed' ? policy.stop(run) : undefined;
      verdicts.set(name, { verdict, ...(stop === undefined ? {} : { stop }) });
    }
    return verdicts;
  });
}
