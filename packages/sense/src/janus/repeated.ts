// compass: variance-authority.reach
/**
 * Every break of a test file judged in one run, where the runner's seam can
 * repeat a case: each file is served once with all its breaks behind switches
 * (`switchedText`), the seam (`case-breaks.cts`) runs each planned case clean
 * and then once per break its clean attempt reached, that switch on alone, and
 * says how each attempt ended. A break that attempts cannot judge — one reached
 * as its module loads or in a hook outside any attempt, one a clean attempt did
 * not reach, a case that failed clean, or a runner whose seam says nothing — is
 * left for a run of its own.
 */

import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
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

/** One line the seam writes, as `case-breaks.cts` writes it. */
type Line = {
  readonly outside?: number;
  readonly name?: string;
  readonly break?: number;
  readonly begun?: true;
  readonly hit?: readonly number[];
  readonly failed?: boolean;
  readonly reached?: boolean;
  readonly message?: string;
  readonly stack?: string;
};

/** How often the run's lines are looked at for whether a case ended since. */
const WATCH = 1_000;

/**
 * Start the one run that tries every break of `breaks` in `file`'s cases, in
 * `scratch`. A break whose switch cannot be made is undefined in `judged` from
 * the start, as is every break once the run says nothing of it.
 */
export function repeatedRun(run: RepeatRun, scratch: string, root: string, file: string, breaks: readonly RepeatedBreak[], policy: ExtremePolicy): Repeating {
  const out = join(scratch, 'breaks');
  const planFile = join(scratch, 'breaks.json');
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
  const cases: Record<string, number[]> = {};
  breaks.forEach(({ tests }, id) => {
    if (made[id]) for (const name of tests) (cases[name] ??= []).push(id);
  });
  const controller = new AbortController();
  let idleFor = Number.POSITIVE_INFINITY;
  const ran = (async (): Promise<{ lines: Line[]; late: boolean } | undefined> => {
    if (Object.keys(served).length === 0) return undefined;
    await mkdir(out, { recursive: true });
    await writeFile(planFile, JSON.stringify({ file: realpathSync(resolve(root, file)), out, cases }));
    // A run with no case ending for as long as a break may take has one hung: it is stopped, and what it said so far stands.
    let size = -1;
    let since = performance.now();
    const watch = setInterval(() => {
      void grown(out).then((now) => {
        if (now !== size) {
          size = now;
          since = performance.now();
        } else if (performance.now() - since > idleFor) controller.abort();
      });
    }, WATCH);
    try {
      const { served: ended } = await run(served, policy.unbrokenDeadline, { env: { [caseBreaks.PLAN_VARIABLE]: planFile }, signal: controller.signal });
      if (ended === undefined || ended.unread.length > 0) return undefined;
      return { lines: await linesIn(out), late: ended.late };
    } finally {
      clearInterval(watch);
    }
  })();
  return {
    idle: (milliseconds) => void (idleFor = milliseconds),
    stop: () => controller.abort(),
    judged: async (tests) => {
      const said = await ran;
      return said === undefined ? breaks.map(() => undefined) : judge(said.lines, breaks.map((each) => each.tests.filter((name) => tests.has(name))), made, said.late, root, policy);
    },
  };
}

/** How many bytes the seam has written so far. */
async function grown(out: string): Promise<number> {
  let total = 0;
  for (const name of await readdir(out).catch(() => [])) total += (await stat(join(out, name)).catch(() => ({ size: 0 }))).size;
  return total;
}

async function linesIn(out: string): Promise<Line[]> {
  const lines: Line[] = [];
  for (const name of await readdir(out).catch(() => [])) {
    for (const text of (await readFile(join(out, name), 'utf8')).split('\n')) {
      if (text === '') continue;
      try {
        lines.push(JSON.parse(text) as Line);
      } catch {
        // A line cut short by a stopped run says nothing.
      }
    }
  }
  return lines;
}

/**
 * Each break's verdicts, test by test, or undefined when a run of its own must
 * judge it: some test it names has no attempt that says. A break one test hung
 * on hangs every test of it, as a run of its own that ran to its deadline says.
 */
function judge(lines: readonly Line[], judged: readonly (readonly string[])[], made: readonly boolean[], late: boolean, root: string, policy: ExtremePolicy): (ReadonlyMap<string, RepeatedEnd> | undefined)[] {
  const outside = new Set<number>();
  const clean = new Map<string, { hit: ReadonlySet<number>; failed: boolean } | 'twice'>();
  const ended = new Map<string, Line>();
  const begun = new Set<string>();
  const key = (name: string, id: number): string => `${name}\0${id}`;
  for (const line of lines) {
    if (line.outside !== undefined) outside.add(line.outside);
    else if (line.name === undefined) continue;
    else if (line.hit !== undefined) clean.set(line.name, clean.has(line.name) ? 'twice' : { hit: new Set(line.hit), failed: line.failed === true });
    else if (line.break === undefined) continue;
    else if (line.begun === true) begun.add(key(line.name, line.break));
    else ended.set(key(line.name, line.break), line);
  }
  return judged.map((tests, id) => {
    if (!made[id] || outside.has(id) || tests.length === 0) return undefined;
    const verdicts = new Map<string, RepeatedEnd>();
    for (const name of tests) {
      const own = clean.get(name);
      // A case run twice, or one that failed clean or did not reach the break clean, is not judged by its attempts.
      if (own === undefined || own === 'twice' || own.failed || !own.hit.has(id)) return undefined;
      const end = ended.get(key(name, id));
      if (end !== undefined) {
        const last = recordedAttempt(name, observedAttempt(1, 'fail', { message: end.message, stack: end.stack }), root);
        const run = { stopped: end.failed === true, entered: end.reached === true, last };
        const verdict = policy.verdict(run);
        const stop = verdict === 'noticed' ? policy.stop(run) : undefined;
        verdicts.set(name, { verdict, ...(stop === undefined ? {} : { stop }) });
      } else if (begun.has(key(name, id))) {
        // An attempt that began and never ended: the run was stopped under it, or its worker died, which a run of its own judges.
        if (!late) return undefined;
        return new Map(tests.map((each): [string, RepeatedEnd] => [each, { verdict: 'hung' }]));
      } else return undefined;
    }
    return verdicts;
  });
}
