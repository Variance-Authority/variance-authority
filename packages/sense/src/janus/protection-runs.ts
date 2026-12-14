// compass: variance-authority.reach
/** Launch and read the private runs that establish a baseline and judge each break. */

import type { StdioOptions } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { NativeJourneyCase } from '../native-journeys.js';
import { CACHE_VARIABLE, configuredCacheRoot } from '../test-selection/cache-layers.js';
import caseBreaks from '../test-selection/case-breaks.cjs';
import { judgedBy, readBy, type ExtremeRefusal, type TestRead } from './extreme.js';
import type { ExtremePolicy } from './extreme-policy.js';
import type { Unbroken } from './reuse.js';
import { servedRun } from './serve-base.js';

/** How many tests an unbroken run leaves out, every one where it was refused. */
export function leftOut(unbroken: Unbroken | ExtremeRefusal): number {
  return 'refused' in unbroken ? Number.POSITIVE_INFINITY : unbroken.left.filter((why) => why !== undefined).length;
}

/** Why no run may start: a configured cache root every run would record into, or a platform that cannot stop what a run started. */
export function refusedBeforeRuns(root: string): ExtremeRefusal | undefined {
  if (configuredCacheRoot(root) !== undefined) {
    return { refused: 'the checkout\'s configuration names a cache root, which every run of the command records into, so a broken run would land in the record: ask from a checkout whose configuration names none' };
  }
  // Windows stops a process alone, not what it started, so a run stopped at its deadline would leave its workers running.
  if (process.platform === 'win32') return { refused: 'on Windows a run stopped at its deadline leaves the processes it started running, so a break that hangs cannot be stopped whole: ask on another platform' };
  return undefined;
}

/**
 * Each run records into a cache of its own under `scratch`, so what a run's
 * record says is that run's: no break folds into the checkout's record or into
 * another run's. What a run prints goes nowhere: the verdicts are read from
 * the record, and every run passed through would print the runner's whole
 * output again.
 */
export function runIn(scratch: string, command: readonly [string, ...string[]], cwd: string) {
  const stdio: StdioOptions = 'ignore';
  return async (files: Readonly<Record<string, string>>, deadline: number, extra: { readonly env?: Readonly<Record<string, string>>; readonly preload?: string; readonly signal?: AbortSignal; readonly cacheEnv?: (cache: string) => Readonly<Record<string, string>> } = {}) => {
    const cache = await mkdtemp(join(scratch, 'run-'));
    const supervision = { stdio, deadline, ...(extra.signal === undefined ? {} : { signal: extra.signal }) };
    const served = await servedRun(files, new Set(), command, cwd, { env: { ...extra.env, ...extra.cacheEnv?.(cache), [CACHE_VARIABLE]: cache }, ...(extra.preload === undefined ? {} : { preload: extra.preload }), supervision });
    return { served, cache };
  };
}

/**
 * `width` runs with nothing broken, at once as the breaks run, whether each
 * test stopped in each of them, undefined where a run's record does not say,
 * and what each test read; `collided` when a test stopped in some of the runs
 * and not in the others.
 * Refused when the command cannot start or is still running after the
 * unbroken deadline. `deadline` is what a break may take.
 */
export async function baselineOf(ran: ReturnType<typeof runIn>, root: string, file: string, tests: readonly NativeJourneyCase[], command: readonly [string, ...string[]], policy: ExtremePolicy, width: number): Promise<{ readonly unbroken: Unbroken | ExtremeRefusal; readonly collided: boolean }> {
  const begun = performance.now();
  const runs = await Promise.all(Array.from({ length: width }, () => ran({}, policy.unbrokenDeadline)));
  const elapsed = performance.now() - begun;
  try {
    if (runs.some(({ served }) => served === undefined)) return { unbroken: { refused: `\`${command[0]}\` could not be started: no such command` }, collided: false };
    if (runs.some(({ served }) => served!.late)) return { unbroken: { refused: 'the command was still running with nothing broken after ten minutes, so it was stopped: ask with a command that runs the one test' }, collided: false };
    const exit = runs.find(({ served }) => served!.exit !== 0)?.served!.exit ?? runs[0]!.served!.exit;
    const ends = tests.map((test) => runs.map(({ served, cache }) => ({ ...judgedBy(root, file, test, cache), exit: served!.exit })));
    const left = ends.map((each) => policy.leftOut(each, exit));
    const collided = ends.some((each) => policy.collides(each));
    const cases = new Map(tests.map((test, at) => [test.name, Math.max(1, ...ends[at]!.map((end) => end.cases ?? 0))]));
    if (left.every((why) => why !== undefined)) {
      const why = tests.map((test, at) => `${test.name}: ${left[at]}`).join('; ');
      return { collided, unbroken: { refused: `no test of ${file} ends with nothing broken in a record the command leaves (exit ${exit}), so no break can be judged: ${why}. Run the tests with a command that records them, such as the runner under \`variance\`, and alone to see why one stops` } };
    }
    // What each test read, from the first run whose record says.
    const learnt = new Map(tests.map((test, at) => {
      const reads = runs.reduce<TestRead | undefined>((found, { cache }) => found ?? readBy(root, file, test, cache, cases.get(test.name)! > 1), undefined);
      return [test.name, { reads, cases: cases.get(test.name)!, ...(left[at] === undefined ? {} : { left: left[at] }) }] as const;
    }));
    return { unbroken: { deadline: caseBreaks.deadlineAfter(policy.deadline, elapsed), left, cases, learnt }, collided };
  } finally {
    await Promise.all(runs.map(({ cache }) => rm(cache, { recursive: true, force: true })));
  }
}
