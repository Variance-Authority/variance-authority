// compass: variance-authority.reach
/**
 * Every break of a test file judged in a few shared runs: the file is served
 * once with each break behind a switch (`switchedText`), its cases are split
 * across as many runs as breaks go at once, and the runner's seam repeats each
 * case once per break its clean attempt reached, that switch on alone, then
 * clean again. Each break answers with the tests its attempts judged, as
 * `judge` says, and the caller says which break a run of its own judges. The first run goes alone until its seam says what it
 * planned, so a runner without one (Jest and Rstest have none yet) costs a run.
 */

import { mkdir, open, readdir, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { place } from '@variance-authority/core/shard';
import caseBreaks from '../test-selection/case-breaks.cjs';
import { physical } from '../physical.js';
import { observedAttempt, recordedAttempt } from '../test-selection/attempts-record.js';
import { switchedText, type BreakOperator, type BrokenSpan } from './break-text.js';
import type { FineSite } from './fine-break.js';
import type { ExtremePolicy, Stop, Verdict } from './extreme-policy.js';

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

/** A runner that runs the command with files served, extra environment, a module every Node process it starts requires first, and a signal that stops it. */
export type RepeatRun = (
  files: Readonly<Record<string, string>>,
  deadline: number,
  extra: { readonly env: Readonly<Record<string, string>>; readonly preload: string; readonly signal: AbortSignal },
) => Promise<{ readonly served: { readonly late: boolean; readonly unread: readonly string[] } | undefined }>;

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
 * for a break none did, and `hung` which breaks a run went quiet under.
 */
export interface Repeating {
  idle(milliseconds: number): void;
  stop(): Promise<void>;
  judged(tests: ReadonlySet<string>): Promise<readonly (ReadonlyMap<string, RepeatedEnd> | undefined)[]>;
  /** Once `judged` has settled, the breaks a run went quiet under that no pass judged, each of which a run of its own must judge. */
  hung(): ReadonlySet<number>;
  /** Once `judged` has settled, each break's tests named to `judged` that said nothing under it. */
  unsaid(): readonly (readonly string[])[];
  /** Once `judged` has settled, whether a run's seam said what it planned, undefined when no run started or the first ended, stopped or serving nothing, before its seam could say: a runner without the seam repeats no case in place. */
  seamed(): boolean | undefined;
}

/** The seam, required first in every Node process a shared run starts: one that opens no attempt, as a process the case starts, says each break it reaches was reached outside any. */
const SEAM = fileURLToPath(new URL('../test-selection/case-breaks.cjs', import.meta.url));

/** One line the seam writes, as `case-breaks.cts` reads it back. */
type Line = ReturnType<typeof caseBreaks.linesOf>[number];

/** One run of the split: whether its seam said what it planned, undefined when the run ended before it could; what it said once over, or undefined when it says nothing; and how to set its quiet deadline and stop it. */
interface Shard {
  readonly seamed: Promise<boolean | undefined>;
  readonly said: Promise<{ readonly lines: readonly Line[]; readonly idled: boolean } | undefined>;
  idle(milliseconds: number): void;
  stop(): void;
}

/**
 * Start the runs that try every break of `breaks` in `file`'s cases, at most
 * `width` of them, in `scratch`. A break whose switch cannot be made is
 * undefined in `judged` from the start, as is every break the runs say nothing
 * of. A case its run went quiet under ran no later break and no closing clean
 * attempt, so none of its breaks is judged: another pass tries them without the
 * break it hung on, until no pass goes quiet.
 */
export function repeatedRun(run: RepeatRun, scratch: string, root: string, file: string, breaks: readonly RepeatedBreak[], policy: ExtremePolicy, width: number): Repeating {
  let current = onePass(run, scratch, root, file, breaks, policy, width);
  let idleFor: number | undefined;
  let stopped = false;
  const hanging = new Set<number>();
  let seamed: boolean | undefined;
  let unsaidIn: readonly (readonly string[])[] = [];
  return {
    idle: (milliseconds) => {
      idleFor = milliseconds;
      current.idle(milliseconds);
    },
    stop: async () => {
      stopped = true;
      await current.stop();
    },
    hung: () => hanging,
    seamed: () => seamed,
    unsaid: () => unsaidIn,
    judged: async (tests) => {
      // What each test said under each break, kept across passes: a pass runs again only the tests of a break that said nothing.
      const ends: Map<string, RepeatedEnd>[] = breaks.map(() => new Map());
      const unsaid = (id: number): string[] => breaks[id]!.tests.filter((name) => tests.has(name) && !ends[id]!.has(name));
      const keep = (said: readonly (ReadonlyMap<string, RepeatedEnd> | undefined)[], ids: readonly number[]): void =>
        said.forEach((each, own) => each?.forEach((end, name) => ends[ids[own]!]!.set(name, end)));
      let passed = breaks.map((_, id) => id);
      keep(await current.judged(tests), passed);
      seamed = await current.seamed();
      for (let stalled = await current.stalled(), pass = 1; stalled.breaks.size > 0 && !stopped; pass += 1) {
        for (const own of stalled.breaks) if (unsaid(passed[own]!).length > 0) hanging.add(passed[own]!);
        const again = passed.filter((id) => !hanging.has(id) && unsaid(id).some((name) => stalled.cases.has(name)));
        if (again.length === 0) break;
        await current.stop();
        current = onePass(run, join(scratch, `pass-${pass}`), root, file, again.map((id) => ({ ...breaks[id]!, tests: unsaid(id).filter((name) => stalled.cases.has(name)) })), policy, width);
        if (idleFor !== undefined) current.idle(idleFor);
        keep(await current.judged(tests), again);
        passed = again;
        stalled = await current.stalled();
      }
      unsaidIn = breaks.map((_, id) => unsaid(id));
      return ends.map((each) => (each.size > 0 ? each : undefined));
    },
  };
}

/** One pass of the runs over `breaks`, and which breaks and cases each run that went quiet was repeating. */
function onePass(run: RepeatRun, scratch: string, root: string, file: string, breaks: readonly RepeatedBreak[], policy: ExtremePolicy, width: number): Omit<Repeating, 'hung' | 'seamed' | 'unsaid'> & { seamed(): Promise<boolean | undefined>; stalled(): Promise<{ breaks: ReadonlySet<number>; cases: ReadonlySet<string> }> } {
  const files = new Map<string, { source: string; ids: number[] }>();
  breaks.forEach(({ path, source }, id) => {
    const held = files.get(path) ?? { source, ids: [] };
    held.ids.push(id);
    files.set(path, held);
  });
  const made = breaks.map(() => false);
  const fine = new Set(breaks.flatMap(({ span }, id) => ('switched' in span ? [id] : [])));
  const served: Record<string, string> = {};
  const on = (id: number): string => `globalThis[Symbol.for(${JSON.stringify(caseBreaks.SWITCH)})]?.(${id})`;
  for (const [path, { source, ids }] of files) {
    const switched = switchedText(path, source, ids.map((id) => ({ span: breaks[id]!.span, operator: breaks[id]!.operator, on: on(id) })));
    switched.made.forEach((each, at) => (made[ids[at]!] = each === true));
    if (switched.made.some((each) => each === true)) served[path] = switched.text;
  }
  const cases = new Map<string, number[]>();
  breaks.forEach(({ tests }, id) => {
    if (made[id]) for (const name of tests) cases.set(name, [...(cases.get(name) ?? []), id]);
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
      await rest;
      const said = await Promise.all(split.map((_, at) => shards[at]?.said));
      const idled = new Set(split.flatMap((shard, at) => (said[at]?.idled === true ? [...shard.keys()] : [])));
      return judge(said.flatMap((each) => each?.lines ?? []), breaks.map((each) => each.tests.filter((name) => tests.has(name))), made, idled, root, file, fine, policy);
    },
    stalled: async () => {
      await rest;
      const said = await Promise.all(split.map((_, at) => shards[at]?.said));
      const stalled = { breaks: new Set<number>(), cases: new Set<string>() };
      split.forEach((shard, at) => {
        if (said[at]?.idled !== true) return;
        const lines = said[at].lines;
        const ended = new Set(lines.flatMap((line) => ('reached' in line ? [`${line.name}\0${line.break}`] : [])));
        // A case the run never began is left as unjudged as the one it hung on.
        for (const name of shard.keys()) stalled.cases.add(name);
        for (const line of lines) {
          if (!('begun' in line) || !shard.has(line.name) || ended.has(`${line.name}\0${line.break}`)) continue;
          stalled.breaks.add(line.break);
        }
      });
      return stalled;
    },
  };
}

/** The cases split into at most `width` parts with as near as may be as many attempts each, the cases with the most breaks placed first. */
function shardsOf(cases: ReadonlyMap<string, readonly number[]>, width: number): Map<string, readonly number[]>[] {
  const held = [...cases];
  const { owner } = place(held.map(([key, ids]) => ({ key, costs: [ids.length + 2] })), Math.min(width, cases.size));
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
  // Until when each case whose attempt the seam stopped is held by the runner, in which the run is silent past the quiet deadline.
  const holds = new Map<string, number>();
  // Each file's whole lines and how far it is read, so each change reads only what was added since: the seam says there how many cases it planned, and how long it waits for the runner.
  const files = new Map<string, { to: number; lines: Line[] }>();
  const changed = new Set<string>();
  let everyFile = false;
  let reading = false;
  let drained: Promise<void> = Promise.resolve();
  const listen = (_event: string, name: string | null): void => {
    rearm();
    if (name) changed.add(name);
    else everyFile = true;
    void readAdded();
  };
  // One pass at a time; a change heard meanwhile is read by the pass under way, with every other change since.
  const readAdded = (): Promise<void> => {
    if (!reading) {
      reading = true;
      drained = (async () => {
        try {
          while (everyFile || changed.size > 0) {
            // Taken before the listing is awaited, so a change heard while it lists is read on the next turn.
            const listed = everyFile;
            const names = [...changed];
            everyFile = false;
            changed.clear();
            for (const name of listed ? await readdir(out).catch(() => []) : names) await readFrom(name);
          }
        } finally {
          reading = false;
        }
      })();
    }
    return drained;
  };
  const readFrom = async (name: string): Promise<void> => {
    const file = files.get(name) ?? { to: 0, lines: [] };
    files.set(name, file);
    // A file that cannot be read, as one that is not there yet, has nothing added.
    const handle = await open(join(out, name), 'r').catch(() => undefined);
    if (handle === undefined) return;
    let added = Buffer.alloc(0);
    try {
      const { size } = await handle.stat();
      if (size > file.to) {
        const bytes = Buffer.alloc(size - file.to);
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, file.to);
        added = bytes.subarray(0, bytesRead);
      }
    } catch {
      // A read that fails costs this read alone; the next change reads from the same place.
    } finally {
      await handle.close().catch(() => undefined);
    }
    // A line still being written is read once it ends.
    const whole = added.lastIndexOf(0x0a) + 1;
    if (whole === 0) return;
    file.to += whole;
    for (const line of caseBreaks.linesOf(added.subarray(0, whole).toString('utf8'))) {
      file.lines.push(line);
      if ('planned' in line) heard(true);
      if ('waits' in line) {
        if (line.waits > 0) holds.set(line.name, Date.now() + line.waits);
        else holds.delete(line.name);
        rearm();
      }
    }
  };
  // Every line of every file, once what was added since the last change is read too.
  const everyLine = async (): Promise<Line[]> => {
    everyFile = true;
    await readAdded();
    return [...files.values()].flatMap(({ lines }) => lines);
  };
  // A deadline that names a case that never ended, not a wait for one to settle: each line the seam writes starts it again, and it stops the run. `supervised`'s deadline is the whole run's, fixed as it starts, so it cannot be this one.
  const rearm = (): void => {
    clearTimeout(quiet);
    if (over || deaf || !Number.isFinite(idleFor)) return;
    quiet = setTimeout(() => {
      idled = true;
      controller.abort();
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
        const { served: ended } = await run(served, policy.unbrokenDeadline, { env: { [caseBreaks.PLAN_VARIABLE]: planFile }, preload: SEAM, signal: controller.signal });
        finished = ended !== undefined && !controller.signal.aborted;
        if (ended === undefined || ended.unread.length > 0) return undefined;
        return { lines: await everyLine(), idled };
      } finally {
        watcher?.close();
      }
    } finally {
      over = true;
      clearTimeout(quiet);
      // A line the watcher had no time to read is still read here.
      heard((await everyLine()).some((line) => 'planned' in line) || (finished ? false : undefined));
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

/**
 * Each break's verdicts, test by test, undefined for a break reached outside
 * any attempt (as its module loads, in a hook, in a process the case starts),
 * and without a test whose attempts do not say: one a clean attempt reached and
 * its break attempt did not, a skipped one, a case that failed clean or closed
 * otherwise, or a run stopped at its whole deadline. A break left without a test
 * is judged by another pass when its case went quiet, and the caller says
 * whether a run of its own judges it. A test whose break attempt the seam stopped at its case's
 * deadline hung, and the break's other tests keep their verdicts. A break the
 * run went quiet under, with nothing but the clean attempt run before, hangs
 * every test of it, as a run of its own that ran to its deadline says.
 */
function judge(lines: readonly Line[], judged: readonly (readonly string[])[], made: readonly boolean[], idled: ReadonlySet<string>, root: string, asked: string, fine: ReadonlySet<number>, policy: ExtremePolicy): (ReadonlyMap<string, RepeatedEnd> | undefined)[] {
  const outside = new Set<number>();
  // What a clean attempt hit, or why it says nothing: it failed or skipped, or the case ran twice.
  type Clean = ReadonlySet<number> | 'failed' | 'twice';
  const clean = new Map<string, Clean>();
  const control = new Map<string, Clean>();
  const ended = new Map<string, Extract<Line, { reached: boolean }>>();
  const begun = new Map<string, number>();
  const key = (name: string, id: number): string => `${name}\0${id}`;
  for (const line of lines) {
    if ('planned' in line || 'waits' in line) continue;
    if ('outside' in line) outside.add(line.outside);
    else if ('begun' in line) begun.set(key(line.name, line.break), line.repeat);
    // Failed after it closed, as in the teardown of a hook around it: it did not close as it opened.
    else if ('late' in line) control.set(line.name, 'failed');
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
      if (!(own instanceof Set)) continue;
      if (!own.has(id)) {
        // A fine break stands inside a region the test entered, where the clean attempt says it was not reached; a region's break is the record's, so a clean attempt that missed it disagrees with the record.
        if (!fine.has(id)) continue;
        verdicts.set(name, { verdict: 'notReached' });
        continue;
      }
      const end = ended.get(key(name, id));
      if (end === undefined) {
        // Begun and never ended: hung, when the run went quiet under it as a run of its own would, and no break ran before it.
        if (begun.get(key(name, id)) !== 1 || !idled.has(name)) continue;
        return new Map(tests.map((each): [string, RepeatedEnd] => [each, { verdict: 'hung' }]));
      }
      // The break attempt must take the path the clean ones took, and the case must close as it opened.
      if (!end.reached || end.skipped === true || !same(own, control.get(name))) continue;
      // Stopped by the seam at the deadline the case's clean attempt gives: this test hung, and the break's other tests keep what they say.
      if (end.hung === true) {
        verdicts.set(name, { verdict: 'hung' });
        continue;
      }
      const last = recordedAttempt(name, observedAttempt(1, 'fail', { message: end.message, stack: end.stack, name: end.error }), root);
      const run = { stopped: end.failed, entered: true, last, asked };
      const verdict = policy.verdict(run);
      const stop = verdict === 'proven' || verdict === 'noticed' || verdict === 'failed' ? policy.stop(run) : undefined;
      verdicts.set(name, { verdict, ...(stop === undefined ? {} : { stop }) });
    }
    return verdicts;
  });
}
