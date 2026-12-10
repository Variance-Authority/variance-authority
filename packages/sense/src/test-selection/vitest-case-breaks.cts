// compass: variance-authority.reach
/**
 * Vitest's seam for a case repeated once per break: each planned case runs
 * clean, then once per break its clean attempt reached with that break's switch
 * on alone, and clean again after every group of those and after the last,
 * through the case's own `repeats`, and each attempt ends in one line on the
 * switchboard. A test the plan names no break
 * for is skipped. CommonJS for the reason `case-owner.cts` is: the Vitest
 * runner module requires it.
 */

import async = require('node:async_hooks');
import fs = require('node:fs');
import perf = require('node:perf_hooks');
import timers = require('node:timers');
import seam = require('./case-breaks.cjs');

// Taken as this module loads, before a test can fake the clock: an attempt's deadline is real time.
const now = perf.performance.now.bind(perf.performance);
const clock = { setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout };

/**
 * How many break attempts one closing clean attempt vouches for, in a case
 * planned `breaks` of them. A run that stalls loses the attempts since the last
 * clean one, so a larger group loses more to each stall, and a smaller one runs
 * more clean attempts: a stall loses at most eight or a sixteenth of the case's
 * breaks, and a case of many breaks closes sixteen times at most.
 */
const groupOf = (breaks: number): number => Math.max(8, Math.ceil(breaks / 16));

type Board = NonNullable<ReturnType<typeof seam.switchboard>>;

/** The timers Vitest keeps from before a test can fake the clock, and sets its limit on each test function with. */
interface RunnerTimers {
  setTimeout: (...args: never[]) => unknown;
  clearTimeout: (timer: never) => void;
}

/** Vitest's timers, kept under a symbol of its own that it exports nowhere, or undefined before it keeps them. */
function runnerTimers(): RunnerTimers | undefined {
  const key = Object.getOwnPropertySymbols(globalThis).find((symbol) => symbol.description === 'vitest:SAFE_TIMERS');
  return key === undefined ? undefined : (globalThis as unknown as Record<symbol, RunnerTimers | undefined>)[key];
}

/** The runner's limit on one attempt: how long it is, and, once its timer is seen, how to end it now as if it had fired. */
interface Limit {
  readonly ms: number;
  end?: () => void;
}

const watched = new WeakSet<RunnerTimers>();

/** A test as the runner hands it here: only what is read. */
interface Task {
  readonly type?: string;
  readonly tasks?: readonly Task[];
  readonly concurrent?: boolean;
  readonly fails?: boolean;
  repeats?: number;
  /** Milliseconds the runner lets the test function run before it stops it; 0 or absent for no limit. */
  readonly timeout?: number;
  /** The signal the runner aborts when that limit stops the test function, one for every attempt of the test. */
  readonly context?: { readonly signal?: { readonly aborted?: boolean } };
  /** As the project sets it: a count, or an object whose `count` is one. */
  readonly retry?: number | { readonly count?: number };
  /** The async assertions of the test not yet settled, one list for every attempt: the runner waits for each of them once a test function ends. */
  promises?: unknown[] | undefined;
  /** A file task's own path. */
  readonly filepath?: string;
  readonly result?: { state?: string; pending?: boolean; note?: string; errors?: { name?: unknown; message?: unknown; stack?: unknown }[] | undefined };
}

/** One planned case in this worker: its breaks in plan order, what its clean attempt hit, and how far it got. */
interface Planned {
  readonly name: string;
  readonly breaks: readonly number[];
  hit?: ReadonlySet<number>;
  /** Whether a clean attempt, the first or a closing one, failed or skipped: no later break is tried. */
  cleanFailed?: boolean;
  /** Milliseconds the clean attempt's test function ran, which a break attempt's deadline is scaled from. */
  took?: number;
  /** A break attempt stopped here, until it settles: the runner's own limit on it fails whichever attempt of the test runs when it fires, or when the stopped attempt settles past it. */
  stopped?: PromiseLike<unknown>;
  /** The line saying the next break attempt began, written once that attempt starts after `stopped` settles: a run waiting out the limit has not begun it. */
  held?: { readonly name: string; readonly repeat: number; readonly break: number; readonly begun: true };
  tried: number;
  /** How many break attempts ran since the last clean one: any owes a closing clean attempt. */
  open: number;
  /** How many errors the case held as its last closing attempt ended, until what came after it is read. */
  closedWith?: number;
}

/** Whether a test function's result is a promise to wait on. */
function thenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as { then?: unknown } | null)?.then === 'function';
}

/** How many times the runner retries a failed attempt of `task`, read as Vitest reads it. */
function retries(task: Task): number {
  return typeof task.retry === 'number' ? task.retry : (task.retry?.count ?? 0);
}

type Hooks = ReturnType<typeof hooksOf>;

const made = new WeakMap<Board, Hooks>();

/** The hooks the runner calls, or undefined when no plan is named. */
function caseBreaks(env: NodeJS.ProcessEnv = process.env): Hooks | undefined {
  const board = seam.switchboard(env);
  if (board === undefined) return undefined;
  const held = made.get(board) ?? hooksOf(board);
  made.set(board, held);
  return held;
}

function hooksOf(board: Board) {
  const { plan, write } = board;
  const planned = new WeakMap<object, Planned>();
  // A break attempt's code keeps its attempt through every wait, so what it still runs once stopped stays under its own break, not the one open then. Code an attempt that ended on its own left behind is charged as before, to the attempt open when it runs, where the closing attempt's hits can see it.
  const owner = new async.AsyncLocalStorage<NonNullable<Board['attempt']>>();
  board.owner = () => {
    const started = owner.getStore();
    return started?.kind === 'break' && started.hung === true ? started : undefined;
  };
  // The native call, as `physical` makes when `proves` names the file: only it corrects case.
  const real = (file: string | undefined): string | undefined => {
    try {
      return file === undefined ? undefined : fs.realpathSync.native(file);
    } catch {
      return undefined;
    }
  };
  // A held attempt says it has begun once its hold is over, or at the latest as it ends.
  const release = (own: Planned): void => {
    if (own.held !== undefined) write(own.held);
    delete own.held;
  };
  // The limit of the attempt whose test function is being called now, which the runner sets as the call starts.
  let calling: Limit | undefined;
  const errorsOf = (test: Task): number => test.result?.errors?.length ?? 0;
  // A case that failed after its closing attempt ended did not close as it opened.
  const closed = (test: Task, own: Planned): void => {
    if (own.closedWith !== undefined && (test.result?.state === 'fail' || errorsOf(test) > own.closedWith)) {
      own.cleanFailed = true;
      write({ name: own.name, late: true });
    }
    delete own.closedWith;
  };
  const skippedIn = (result: Task['result']): boolean => result?.state === 'skip' || result?.pending === true;
  return {
    /**
     * Before a file collects, which is when Vitest 4.1 reads its timers as it
     * wraps each test function in its limit, and 5.1 as each call starts: see
     * the timer each limit is set with, so a stopped attempt's limit can be
     * ended at once rather than waited out. The timers are kept where Vitest
     * 4.1 and 5.1 keep them; where they are not found, a stopped attempt's
     * limit is waited out.
     */
    collecting(): void {
      const timers = runnerTimers();
      if (timers === undefined || watched.has(timers)) return;
      watched.add(timers);
      const set = timers.setTimeout;
      timers.setTimeout = function (this: unknown, ...args: never[]) {
        const timer = set.apply(this, args);
        // The first timer of the limit's length set as the call starts is the limit's own: the runner sets it before the test function runs.
        const [fire, ms] = args as unknown as [unknown, unknown];
        if (calling !== undefined && calling.end === undefined && ms === calling.ms && typeof fire === 'function') {
          calling.end = () => {
            timers.clearTimeout(timer as never);
            fire();
          };
        }
        return timer;
      };
    },
    /**
     * Give each planned case a repeat per break and one to close each group on, and say
     * how many there are. A concurrent case is declined, and so is one in a
     * concurrent suite, which runs beside its siblings, since one switch
     * cannot tell two cases apart; so are a case expected to fail and one the
     * project repeats or retries itself, whose retry would run the attempt again
     * under the next break. Gives, per file of the plan, the names of the
     * tests it plans nothing for or declines, for the runner to skip: a run of
     * its own tries a declined case's breaks.
     */
    collected(files: readonly Task[], testName: (task: Task) => string): { readonly file: Task; readonly unplanned: ReadonlySet<string> }[] {
      const shut: { file: Task; unplanned: Set<string> }[] = [];
      for (const file of files) {
        if (real(file.filepath) !== plan.file) continue;
        const unplanned = new Set<string>();
        let count = 0;
        const visit = (task: Task, beside: boolean): void => {
          task.tasks?.forEach((each) => visit(each, beside || task.concurrent === true));
          if (task.type !== 'test') return;
          const name = testName(task);
          const breaks = plan.cases[name];
          if (breaks === undefined || breaks.length === 0 || beside || task.concurrent === true || task.fails === true || (task.repeats ?? 0) > 0 || retries(task) > 0) {
            unplanned.add(name);
            return;
          }
          task.repeats = breaks.length + Math.ceil(breaks.length / groupOf(breaks.length));
          planned.set(task, { name, breaks, tried: 0, open: 0 });
          count += 1;
        };
        visit(file, false);
        write({ planned: count });
        shut.push({ file, unplanned });
      }
      return shut;
    },
    /** Open an attempt: the first clean, each later one with the next break the clean attempt reached, and clean again once a group of them ran or none is left. */
    begin(test: Task, { retry, repeats }: { retry: number; repeats: number }): void {
      const own = planned.get(test);
      if (own === undefined || retry > 0) {
        board.attempt = { kind: 'other' };
        return;
      }
      if (repeats === 0) {
        board.attempt = { kind: 'clean', hit: new Set(), errors: errorsOf(test) };
        return;
      }
      closed(test, own);
      while (own.cleanFailed !== true && own.open < groupOf(own.breaks.length) && own.tried < own.breaks.length) {
        const id = own.breaks[own.tried++]!;
        if (own.hit?.has(id) !== true) continue;
        const begun = { name: own.name, repeat: repeats, break: id, begun: true } as const;
        if (own.stopped === undefined) write(begun);
        else own.held = begun;
        own.open += 1;
        board.attempt = { kind: 'break', id, reached: false, errors: errorsOf(test) };
        return;
      }
      if (own.open > 0) {
        own.open = 0;
        board.attempt = { kind: 'control', hit: new Set(), errors: errorsOf(test) };
        return;
      }
      board.attempt = { kind: 'vacant' };
    },
    /** Whether the attempt open now runs nothing: the clean attempt failed, or no break or closing attempt is left. */
    vacant(): boolean {
      return board.attempt?.kind === 'vacant';
    },
    /**
     * Run the test function of the attempt open now: time it on the clean
     * attempt, and stop it on a break attempt once it has run past the deadline
     * that time gives, as hung. A case repeated in place has loaded already, so
     * its own time is what an attempt of it costs, not a whole run's. Code that
     * never yields cannot be stopped from here, and is left to the run's deadline.
     * The runner's own limit on a stopped attempt would fail whichever attempt
     * runs when it fires, so the next attempt waits until the stopped one
     * settles: the limit is ended as the attempt stops, so the wait is over at
     * once, and where the seam did not see it, the wait lasts until it fires.
     */
    within(test: Task, run: () => unknown): unknown {
      const own = planned.get(test);
      const stopped = own?.stopped;
      if (stopped !== undefined) {
        const waiting = board.attempt;
        // An attempt the runner gave up on while it waited runs nothing once the wait is over.
        return Promise.resolve(stopped).then(() => (board.attempt === waiting ? this.within(test, run) : undefined));
      }
      const attempt = board.attempt;
      if (own === undefined || attempt === undefined) return run();
      if (attempt.kind === 'clean') {
        const started = now();
        const timed = (): void => void (own.took = now() - started);
        const ran = run();
        if (!thenable(ran)) timed();
        else ran.then(timed, timed);
        return ran;
      }
      if (attempt.kind !== 'break') return run();
      const limit: Limit = { ms: test.timeout ?? 0 };
      // The runner sets no limit on a test function whose timeout is zero or unbounded.
      if (limit.ms > 0 && limit.ms < Number.POSITIVE_INFINITY) calling = limit;
      let ran: unknown;
      try {
        ran = owner.run(attempt, run);
      } finally {
        calling = undefined;
      }
      if (own.took === undefined) return ran;
      if (!thenable(ran)) return ran;
      const after = seam.deadlineAfter(plan.deadline, own.took);
      return new Promise((resolve, reject) => {
        const timer = clock.setTimeout(() => {
          attempt.hung = true;
          // Ended now, the runner's limit on the stopped attempt aborts the test's signal, shared by every attempt, before the next one starts: firing later, it would fail the attempt running then. An attempt that would have settled before its limit now leaves the signal aborted too.
          if (limit.ms > 0 && limit.ms < Number.POSITIVE_INFINITY && test.context?.signal?.aborted !== true) {
            const waits = limit.end === undefined && limit.ms > after;
            const settled = (): void => {
              delete own.stopped;
              // The wait is over whichever attempt waited on it, the closing clean one too, which says no begin.
              if (waits) write({ name: own.name, waits: 0 });
              release(own);
            };
            own.stopped = Promise.resolve(ran).then(settled, settled);
            // Aborted, the signal settles the stopped attempt.
            limit.end?.();
            // The limit started with the attempt: until it fires the run writes nothing, and says so, so a run waiting it out is not read as quiet.
            if (waits) write({ name: own.name, waits: limit.ms - after });
          }
          reject(new Error(`variance proves: the test was still running ${after} ms into its attempt under a break, past the deadline its attempt with nothing broken gives, so it was stopped as hung`));
        }, after);
        ran.then(
          (value) => {
            clock.clearTimeout(timer);
            resolve(value);
          },
          (error: unknown) => {
            clock.clearTimeout(timer);
            reject(error);
          },
        );
      });
    },
    /** Close the attempt: say how it ended, and leave a break's failure out of the case's result so the next attempt runs as the first did. */
    end(test: Task, { repeats }: { repeats: number }): void {
      const own = planned.get(test);
      const ended = board.attempt;
      board.attempt = undefined;
      if (own === undefined || ended === undefined) return;
      release(own);
      const result = test.result;
      if (ended.kind === 'clean' || ended.kind === 'control') {
        const failed = result?.state === 'fail' || errorsOf(test) > ended.errors;
        // A skip ends the case: the runner runs no later attempt of it.
        const skipped = skippedIn(result);
        if (ended.kind === 'clean') own.hit = ended.hit;
        else own.closedWith = errorsOf(test);
        own.cleanFailed = failed || skipped;
        write({ name: own.name, repeat: repeats, ...(ended.kind === 'control' ? { control: true } : {}), hit: [...ended.hit], failed, ...(skipped ? { skipped } : {}) });
        return;
      }
      if (ended.kind !== 'break' || result === undefined) return;
      const failed = result.state === 'fail' || errorsOf(test) > ended.errors;
      const skipped = skippedIn(result);
      const first = result.errors?.[ended.errors];
      const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
      const error = text(first?.name);
      const message = text(first?.message);
      const stack = text(first?.stack);
      write({
        name: own.name,
        repeat: repeats,
        break: ended.id,
        reached: ended.reached,
        failed,
        ...(skipped ? { skipped } : {}),
        ...(ended.hung === true ? { hung: ended.hung } : {}),
        ...(error === undefined ? {} : { error }),
        ...(message === undefined ? {} : { message }),
        ...(stack === undefined ? {} : { stack }),
      });
      // A skip under a break is the break's too, so the next attempt runs.
      result.errors?.splice(ended.errors);
      if (result.errors?.length === 0) result.errors = undefined;
      result.state = 'pass';
      delete result.pending;
      delete result.note;
      // An assertion the attempt was stopped in may never settle, and the runner would wait for it at the end of every later attempt. Dropped here, not as the next attempt begins: an `aroundEach` hook has started that attempt's own by then.
      // One that rejects later is nobody's to handle by then, so its rejection is taken here.
      void Promise.allSettled(test.promises ?? []);
      test.promises = undefined;
    },
    /**
     * Once every attempt of the case has run with the hooks around each: say
     * the case failed late when it failed after its closing attempt ended, as
     * the teardown of an `aroundEach` hook does, which runs after the attempt
     * closes, so the case did not close as it opened.
     */
    finished(test: Task): void {
      const own = planned.get(test);
      if (own !== undefined) closed(test, own);
    },
  };
}

export = { caseBreaks };
