// compass: variance-authority.reach
/**
 * Every break of a test file judged in a few shared runs: the file is served
 * once with each break behind a switch (`switchedText`), its cases are split
 * across as many runs as breaks go at once, and the runner's seam repeats each
 * case once per break its clean attempt reached, that switch on alone, and
 * clean again after each group of them. Each break answers with the tests its attempts judged, as
 * `judge` says, and the caller says which break a run of its own judges. The first run goes alone until its seam says what it
 * planned, so a runner without one (Rstest and Playwright have none yet) costs a run.
 */

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { place } from '@variance-authority/core/shard';
import caseBreaks from '../test-selection/case-breaks.cjs';
import { physical } from '../physical.js';
import { observedAttempt, recordedAttempt } from '../test-selection/attempts-record.js';
import { switchedText, type BreakOperator, type BrokenSpan } from './break-text.js';
import type { FineSite } from './fine-break.js';
import type { ExtremePolicy, Served, Stop, Verdict } from './extreme-policy.js';
import type { Placed } from './protection-runs.js';

/** One break to try in the run: the file it is made in, its span and how it is broken, and the tests that entered it by their recorded names. */
export interface RepeatedBreak {
  readonly path: string;
  readonly source: string;
  readonly span: BrokenSpan | FineSite;
  readonly operator: BreakOperator;
  readonly tests: readonly string[];
}

/** What one test did under one break in the run, as a run of its own gives it. */
export type RepeatedVerdict = Verdict | 'hung';

/** A runner that runs the command with files served, extra environment, a module every Node process it starts requires first, and a signal that stops it; `placed`, from a runner that serves a text with lines it did not hold, reads a stop at the line the checkout holds. */
export type RepeatRun = (
  files: Readonly<Record<string, string>>,
  deadline: number,
  extra: { readonly env: Readonly<Record<string, string>>; readonly preload: string; readonly signal: AbortSignal },
) => Promise<{ readonly served: { readonly late: boolean; readonly unread: readonly string[] } | undefined; readonly placed?: Placed }>;

/** What one test did under one break, and how it stopped when it noticed it and its attempt says. */
export interface RepeatedEnd {
  readonly verdict: RepeatedVerdict;
  readonly stop?: Stop;
}

/**
 * The run going: `idle` sets how long it may go without a case ending before
 * it is stopped, `stop` stops it and settles once it has ended however it
 * ended, and `judged` waits for it to end and gives
 * each break's verdicts for the tests named that said one under it, undefined
 * for a break none did, and `alone` which breaks a run went quiet or exited on its own under.
 */
export interface Repeating {
  idle(milliseconds: number): void;
  stop(): Promise<void>;
  /** `shared` is the names of `tests` the command runs more than one test of. The seam repeats each alone and can decline one of them, so none says anything here. */
  judged(tests: ReadonlySet<string>, shared?: ReadonlySet<string>): Promise<readonly (ReadonlyMap<string, RepeatedEnd> | undefined)[]>;
  /** Once `judged` has settled, the breaks a run went quiet or exited on its own under that no pass judged, each of which a run of its own must judge. */
  alone(): ReadonlySet<number>;
  /** Once `judged` has settled, each break's tests named to `judged` that said nothing under it. */
  unsaid(): readonly (readonly string[])[];
  /** Once `judged` has settled, each test's breaks its first clean attempt in a pass reached: a run of its own sees a function entered, and this says a fine site in it was reached. */
  hits(): ReadonlyMap<string, ReadonlySet<number>>;
  /** Once `judged` has settled, whether a run's seam said what it planned, undefined when no run started or the first ended, stopped or serving nothing, before its seam could say: a runner without the seam repeats no case in place. */
  seamed(): boolean | undefined;
}

/** The text of an attempt the seam saw reach the break: the run's own, in the test's own process. The seam does not see a text another run served, so `other` is assumed. */
const HIT: Served = { own: true, other: false, entered: true, ran: true };

/** The seam, required first in every Node process a shared run starts: one that opens no attempt, as a process the case starts, says each break it reaches was reached outside any. */
const SEAM = fileURLToPath(new URL('../test-selection/case-breaks.cjs', import.meta.url));

/** One line the seam writes, as `case-breaks.cts` reads it back. */
type Line = NonNullable<ReturnType<typeof caseBreaks.lineOfEnd>>;

/** One run of the split: whether its seam said what it planned, undefined when the run ended before it could; what it said once over, whether it went quiet and whether it exited on its own before its whole deadline, or undefined when it says nothing; and how to set its quiet deadline and stop it. */
interface Shard {
  readonly seamed: Promise<boolean | undefined>;
  readonly said: Promise<{ readonly lines: readonly Line[]; readonly idled: boolean; readonly exited: boolean; readonly placed?: Placed } | undefined>;
  idle(milliseconds: number): void;
  stop(): void;
}

/**
 * Start the runs that try every break of `breaks` in `file`'s cases, at most
 * `width` of them, in `scratch`. A break whose switch cannot be made is
 * undefined in `judged` from the start, as is every break the runs say nothing
 * of. A case its run went quiet or exited under ran no later break and no
 * clean attempt to close the ones since the last, so none of those is judged:
 * another pass tries them without the break it stalled on, until no pass
 * stalls.
 */
export function repeatedRun(run: RepeatRun, scratch: string, root: string, file: string, breaks: readonly RepeatedBreak[], policy: ExtremePolicy, width: number): Repeating {
  let current = onePass(run, scratch, root, file, breaks, policy, width);
  let idleFor: number | undefined;
  let stopped = false;
  const alone = new Set<number>();
  let seamed: boolean | undefined;
  let unsaidIn: readonly (readonly string[])[] = [];
  const hits = new Map<string, Set<number>>();
  const gather = async (): Promise<void> => {
    for (const [name, hit] of await current.hits()) for (const id of hit ?? []) hits.set(name, (hits.get(name) ?? new Set()).add(id));
  };
  return {
    idle: (milliseconds) => {
      idleFor = milliseconds;
      current.idle(milliseconds);
    },
    stop: async () => {
      stopped = true;
      await current.stop();
    },
    alone: () => alone,
    seamed: () => seamed,
    unsaid: () => unsaidIn,
    hits: () => hits,
    judged: async (tests, shared = new Set()) => {
      const told = new Set([...tests].filter((name) => !shared.has(name)));
      // What each test said under each break, kept across passes: a pass runs again only the tests of a break that said nothing.
      const ends: Map<string, RepeatedEnd>[] = breaks.map(() => new Map());
      const unsaid = (id: number): string[] => breaks[id]!.tests.filter((name) => tests.has(name) && !ends[id]!.has(name));
      const keep = (said: readonly (ReadonlyMap<string, RepeatedEnd> | undefined)[]): void =>
        said.forEach((each, id) => each?.forEach((end, name) => ends[id]!.set(name, end)));
      keep(await current.judged(told));
      await gather();
      seamed = await current.seamed();
      for (let stalled = await current.stalled(), pass = 1; stalled.breaks.size > 0 && !stopped; pass += 1) {
        for (const id of stalled.breaks) if (unsaid(id).length > 0) alone.add(id);
        const left = breaks.map((_, id) => (alone.has(id) ? [] : unsaid(id).filter((name) => told.has(name) && stalled.cases.has(name))));
        if (left.every((names) => names.length === 0)) break;
        await current.stop();
        // Every break keeps its switch, judged or not: a clean attempt that leaves a region, or enters one only another case had, took another path.
        current = onePass(run, join(scratch, `pass-${pass}`), root, file, breaks.map((each, id) => ({ ...each, tests: left[id]! })), policy, width);
        if (idleFor !== undefined) current.idle(idleFor);
        keep(await current.judged(told));
        await gather();
        stalled = await current.stalled();
      }
      unsaidIn = breaks.map((_, id) => unsaid(id));
      return ends.map((each) => (each.size > 0 ? each : undefined));
    },
  };
}

/** One pass of the runs over `breaks`, and which breaks and cases each run that went quiet or exited under a break was repeating. */
function onePass(run: RepeatRun, scratch: string, root: string, file: string, breaks: readonly RepeatedBreak[], policy: ExtremePolicy, width: number): Omit<Repeating, 'alone' | 'seamed' | 'unsaid' | 'hits'> & { hits(): Promise<ReadonlyMap<string, ReadonlySet<number> | undefined>>; seamed(): Promise<boolean | undefined>; stalled(): Promise<{ breaks: ReadonlySet<number>; cases: ReadonlySet<string> }> } {
  const files = new Map<string, { source: string; ids: number[] }>();
  breaks.forEach(({ path, source }, id) => {
    const held = files.get(path) ?? { source, ids: [] };
    held.ids.push(id);
    files.set(path, held);
  });
  const made = breaks.map(() => false);
  const fine = new Set(breaks.flatMap(({ span }, id) => ('switched' in span ? [id] : [])));
  // The breaks of the regions around each one its case may miss: a fine break, and a branch taken always, which is asked of every case of the region around it.
  const isAround = (outer: number, inner: number): boolean => {
    const [a, b] = [breaks[outer]!, breaks[inner]!];
    return outer !== inner && !fine.has(outer) && a.path === b.path && a.span.start <= b.span.start && a.span.end >= b.span.end;
  };
  const every = breaks.map((_, id) => id);
  const mayMiss = every.filter((id) => fine.has(id) || breaks[id]!.operator === 'alwaysTaken');
  const around = new Map(mayMiss.map((id) => [id, new Set(every.filter((at) => isAround(at, id)))]));
  const served: Record<string, string> = {};
  for (const [path, { source, ids }] of files) {
    const asker = caseBreaks.askerIn(source);
    const switched = switchedText(path, source, ids.map((id) => ({ span: breaks[id]!.span, operator: breaks[id]!.operator, on: asker.asking(id) })));
    switched.made.forEach((each, at) => (made[ids[at]!] = each === true));
    if (switched.made.some((each) => each === true)) served[path] = `${switched.text}\n${asker.declared}`; // appended, so the break moves no line
  }
  const cases = new Map<string, number[]>();
  breaks.forEach(({ tests }, id) => {
    if (!made[id]) return;
    for (const name of tests) {
      const ids = cases.get(name);
      if (ids === undefined) cases.set(name, [id]);
      else ids.push(id);
    }
  });
  const real = physical(resolve(root, file));
  const split = Object.keys(served).length === 0 ? [] : shardsOf(cases, width);
  const start = (at: number): Shard => {
    const shard = shardRun(run, join(scratch, `breaks-${at}`), { file: real, cases: Object.fromEntries(split[at]!) }, served, policy);
    if (idleFor !== undefined) shard.idle(idleFor);
    return shard;
  };
  let idleFor: number | undefined;
  let stopped = false;
  const shards: Shard[] = split.length === 0 ? [] : [start(0)];
  // The rest start once the first run's seam says what it planned, nothing included, since the cases it declined say nothing of the others': until then, no line says the runner has the seam.
  const rest = (shards[0]?.seamed ?? Promise.resolve(false)).then((seamed) => {
    if (seamed && !stopped) for (let at = 1; at < split.length; at++) shards.push(start(at));
  });
  // Each run's lines, and the breaks it stalled under, undefined when it did not stall: it went quiet, or exited on its own under a break it began, as a worker out of memory does. One stopped at its whole deadline did not.
  const ended = async () => {
    await rest;
    return Promise.all(split.map(async (shard, at) => {
      const said = await shards[at]?.said;
      if (said === undefined) return undefined;
      const { lines, idled, exited, placed } = said;
      const over = new Set(lines.flatMap((line) => ('reached' in line ? [`${line.name}\0${line.break}`] : [])));
      const under = lines.flatMap((line) => ('begun' in line && shard.has(line.name) && !over.has(`${line.name}\0${line.break}`) ? [line.break] : []));
      return { lines, idled, placed, under: idled || (exited && under.length > 0) ? under : undefined };
    }));
  };
  return {
    seamed: () => rest.then(() => shards[0]?.seamed),
    idle: (milliseconds) => {
      idleFor = milliseconds;
      shards.forEach((shard) => shard.idle(milliseconds));
    },
    stop: async () => {
      stopped = true;
      shards.forEach((shard) => shard.stop());
      await rest;
      await Promise.allSettled(shards.map((shard) => shard.said));
    },
    judged: async (tests) => {
      const said = await ended();
      const idled = new Set(split.flatMap((shard, at) => (said[at]?.idled === true ? [...shard.keys()] : [])));
      const lines = said.flatMap((each) => each?.lines ?? []);
      return judge(lines, breaks.map((each) => each.tests.filter((name) => tests.has(name))), made, idled, root, file, fine, around, policy, said.find((each) => each?.placed !== undefined)?.placed ?? ((stop) => stop));
    },
    hits: async () => firstClean((await ended()).flatMap((each) => each?.lines ?? [])),
    stalled: async () => {
      const stalled = { breaks: new Set<number>(), cases: new Set<string>() };
      (await ended()).forEach((each, at) => {
        if (each?.under === undefined) return;
        // A case the run never began is left as unjudged as the one it stalled on.
        for (const name of split[at]!.keys()) stalled.cases.add(name);
        for (const id of each.under) stalled.breaks.add(id);
      });
      return stalled;
    },
  };
}

/** The cases split into at most `width` parts with as near as may be as many attempts each, the cases with the most breaks placed first. */
function shardsOf(cases: ReadonlyMap<string, readonly number[]>, width: number): Map<string, readonly number[]>[] {
  const held = [...cases];
  const { owner } = place(held.map(([key, ids]) => ({ key, costs: [1 + caseBreaks.repeatsOf(ids.length)] })), Math.min(width, cases.size));
  const shards = Array.from({ length: Math.min(width, cases.size) }, () => new Map<string, readonly number[]>());
  held.forEach(([name, ids], at) => shards[owner[at]! - 1]!.set(name, ids));
  return shards;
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
  // A run with no watcher hears no line until it ends, so it has no quiet deadline.
  let deaf = false;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let plannedSaid: ((seamed: boolean | undefined) => void) | undefined;
  const seamed = new Promise<boolean | undefined>((settle) => (plannedSaid = settle));
  // Whether the run ended on its own and served: only then does a run whose seam said nothing say the runner has none.
  let finished = false;
  const heard = (seam: boolean | undefined): void => {
    plannedSaid?.(seam);
    plannedSaid = undefined;
  };
  // Until when each case whose attempt the seam stopped is held by the runner, in which the run is silent past the quiet deadline, and how many of the case's `waits` lines are heard.
  const holds = new Map<string, number>();
  let arms = 0;
  const waited = new Map<string, number>();
  const listen = (): void => {
    rearm();
    void linesIn(out).then(hear);
  };
  // Every change reads every line again, so a read that ends after a later one hears only the lines it has beyond those heard, and a read with more lines than heard is a sign of life.
  let seen = 0;
  const hear = (lines: readonly Line[]): void => {
    const count = new Map<string, number>();
    for (const line of lines) {
      if ('planned' in line) heard(true);
      if (!('waits' in line)) continue;
      const at = (count.get(line.name) ?? 0) + 1;
      count.set(line.name, at);
      if (at <= (waited.get(line.name) ?? 0)) continue;
      waited.set(line.name, at);
      if (line.waits > 0) holds.set(line.name, Date.now() + line.waits);
      else holds.delete(line.name);
    }
    if (lines.length <= seen) return;
    seen = lines.length;
    rearm();
  };
  // A deadline that names a case that never ended: each line the seam writes starts it again, it waits out the longest hold the seam announced, and it stops the run. `supervised`'s deadline is the whole run's, fixed as it starts, so it cannot be this one.
  const rearm = (): void => {
    clearTimeout(quiet);
    if (over || deaf || !Number.isFinite(idleFor)) return;
    const armed = (arms += 1);
    // The watcher misses what is written before its stream is live, so the run is stopped only once a last read hears nothing new.
    quiet = setTimeout(() => {
      void linesIn(out).then((lines) => {
        hear(lines);
        if (armed !== arms || over || deaf) return;
        idled = true;
        controller.abort();
      });
    }, idleFor + Math.max(0, ...[...holds.values()].map((until) => until - Date.now())));
  };
  const unheard = (): void => {
    deaf = true;
    clearTimeout(quiet);
  };
  const said = (async () => {
    try {
      await mkdir(out, { recursive: true });
      await writeFile(planFile, JSON.stringify({ ...plan, out, deadline: policy.attempt }));
      // Without a watcher the run has no quiet deadline and starts the rest of the split once it ends; the lines are read then all the same.
      const watcher = (() => {
        try {
          return watch(out, listen).on('error', unheard);
        } catch {
          unheard();
          return undefined;
        }
      })();
      try {
        rearm();
        const { served: ended, placed } = await run(served, policy.unbrokenDeadline, { env: { [caseBreaks.PLAN_VARIABLE]: planFile }, preload: SEAM, signal: controller.signal });
        finished = ended !== undefined && !controller.signal.aborted;
        if (ended === undefined || ended.unread.length > 0) return undefined;
        return { lines: await linesIn(out), idled, exited: finished && !ended.late, ...(placed === undefined ? {} : { placed }) };
      } finally {
        watcher?.close();
      }
    } finally {
      over = true;
      clearTimeout(quiet);
      // A line the watcher had no time to read is still read here.
      heard((await linesIn(out)).some((line) => 'planned' in line) || (finished ? false : undefined));
    }
  })();
  // Awaited by `judged`; until then a failure here is not unhandled.
  said.catch(() => undefined);
  return {
    seamed,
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

/** What each case's first clean attempt hit, undefined when that failed or skipped or the case ran twice. */
function firstClean(lines: readonly Line[]): Map<string, ReadonlySet<number> | undefined> {
  const first = new Map<string, ReadonlySet<number> | undefined>();
  for (const line of lines) {
    if ('hit' in line && line.control !== true) first.set(line.name, first.has(line.name) || line.failed || line.skipped === true ? undefined : new Set(line.hit));
  }
  return first;
}

/** The lines every file in `out` holds; a file that cannot be read, as one that is not there yet, says nothing, as a line cut short does. */
async function linesIn(out: string): Promise<Line[]> {
  const lines: Line[] = [];
  for (const name of await readdir(out).catch(() => [])) lines.push(...caseBreaks.linesOf(await readFile(join(out, name), 'utf8').catch(() => '')));
  return lines;
}

/**
 * Each break's verdicts, test by test: undefined for a break reached outside
 * any attempt, and without a test whose attempts do not say. A break attempt
 * says something only between two clean attempts that took the path of the
 * case's first. The caller says what judges a break left without a test:
 * another pass when its case stalled, or a run of its own. `placed` reads a
 * stop at the line the checkout holds.
 */
function judge(lines: readonly Line[], judged: readonly (readonly string[])[], made: readonly boolean[], idled: ReadonlySet<string>, root: string, asked: string, fine: ReadonlySet<number>, around: ReadonlyMap<number, ReadonlySet<number>>, policy: ExtremePolicy, placed: Placed): (ReadonlyMap<string, RepeatedEnd> | undefined)[] {
  const outside = new Set<number>();
  const first = firstClean(lines);
  type Ended = Extract<Line, { reached: boolean }>;
  // Each case: what its first clean attempt hit, undefined when that failed or skipped or the case ran twice; the break attempts ended since its last clean one; those of the group the last one closed; and whether that one took the first one's path.
  interface Case {
    hit: ReadonlySet<number> | undefined;
    open: Ended[];
    closed: readonly Ended[];
    sound: boolean;
  }
  const cases = new Map<string, Case>();
  // The break attempts whose group opened and closed on the path of the case's first clean attempt.
  const ended = new Map<string, Ended>();
  // The break attempts begun and not ended, by the repeat each began as.
  const begun = new Map<string, number>();
  const key = (name: string, id: number): string => `${name}\0${id}`;
  for (const line of lines) {
    if ('planned' in line || 'waits' in line) continue;
    // Reached as its module loads, in a hook or in a process the case starts.
    if ('outside' in line) outside.add(line.outside);
    else if ('begun' in line) begun.set(key(line.name, line.break), line.repeat);
    else if ('hit' in line && line.control !== true) cases.set(line.name, { hit: first.get(line.name), open: [], closed: [], sound: true });
    else {
      // The seam writes a case's first clean attempt before any other line of it that reaches here.
      const own = cases.get(line.name)!;
      if ('hit' in line) {
        const sound = !line.failed && line.skipped !== true && own.hit?.size === line.hit.length && line.hit.every((id) => own.hit!.has(id));
        own.closed = sound && own.sound ? own.open : [];
        for (const each of own.closed) ended.set(key(each.name, each.break), each);
        own.open = [];
        own.sound = sound;
      } else if ('late' in line) {
        // Something failed outside the attempts' own lines: the group before did not close as it opened, and the one open now cannot be told apart from it.
        for (const each of own.closed) ended.delete(key(each.name, each.break));
        own.sound = false;
      } else {
        own.open.push(line);
        begun.delete(key(line.name, line.break));
      }
    }
  }
  return judged.map((tests, id) => {
    if (!made[id] || outside.has(id) || tests.length === 0) return undefined;
    const verdicts = new Map<string, RepeatedEnd>();
    for (const name of tests) {
      const own = cases.get(name)?.hit;
      if (own === undefined) continue;
      if (!own.has(id)) {
        // A clean attempt that entered the region around a fine break, or around a branch taken always, and missed it says it was not reached. One that entered no such region may have been answered by another run's server, and says nothing.
        if (![...(around.get(id) ?? [])].some((each) => own.has(each))) continue;
        verdicts.set(name, { verdict: 'notReached' });
        continue;
      }
      const end = ended.get(key(name, id));
      if (end === undefined) {
        // Begun and never ended: hung, when the run went quiet under it as a run of its own would, and no break ran before it.
        if (begun.get(key(name, id)) !== 1 || !idled.has(name)) continue;
        return new Map(tests.map((each): [string, RepeatedEnd] => [each, { verdict: 'hung' }]));
      }
      // The break attempt must take the path the clean ones took.
      if (!end.reached || end.skipped === true) continue;
      // Stopped by the seam at the deadline the case's clean attempt gives: this test hung, and the break's other tests keep what they say.
      if (end.hung === true) {
        verdicts.set(name, { verdict: 'hung' });
        continue;
      }
      const last = recordedAttempt(name, observedAttempt(1, 'fail', { message: end.message, stack: end.stack, name: end.error }), root);
      // The attempt reached the break in this process, so it ran over this run's text.
      const run = { stopped: end.failed, text: HIT, last, asked, fine: fine.has(id) };
      const verdict = policy.verdict(run);
      const stop = verdict === 'proven' || verdict === 'noticed' || verdict === 'failed' ? placed(policy.stop(run)) : undefined;
      verdicts.set(name, { verdict, ...(stop === undefined ? {} : { stop }) });
    }
    return verdicts;
  });
}
