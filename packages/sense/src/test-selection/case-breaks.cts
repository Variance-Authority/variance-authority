// compass: variance-authority.reach
/**
 * The switch every break of a shared run asks, and the lines its attempts end
 * in, for any runner's seam: the seam opens an attempt, the switch turns that
 * attempt's break on alone, and `linesOf` reads the lines back. CommonJS for
 * the reason `case-owner.cts` is: a runner module and `--require` load it.
 */

import async = require('node:async_hooks');
import fs = require('node:fs');
import path = require('node:path');
import crypto = require('node:crypto');
import perf = require('node:perf_hooks');
import timers = require('node:timers');

// Taken as this module loads, before a test can fake the clock: an attempt's deadline is real time.
const now = perf.performance.now.bind(perf.performance);
const clock = { setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout };

/** The environment that names the plan file. */
const PLAN_VARIABLE = 'VARIANCE_AUTHORITY_BREAKS';

/** The global the served code asks whether its break is on, through the function `askerIn` declares. */
const SWITCH = 'variance-authority.proves.break';

/**
 * The function a served module asks whether a break is on, and the call a
 * break makes. It is declared once at the module's end and hoisted, under a
 * name the source does not spell, so no binding of its own hides it. It reads
 * the switch off the global once it is there, not at every break it passes: in
 * a loop the lookup cost ten times the test. Only a switch found is kept, so
 * one installed after the module loaded is still read. A break starts with a
 * name, so it never joins the line before it.
 */
function askerIn(source: string): { readonly declared: string; readonly asking: (id: number) => string } {
  let name = '__varianceAuthorityBreak';
  for (let more = 1; source.includes(name); more += 1) name = `__varianceAuthorityBreak${more}`;
  return {
    declared: `function ${name}(id) { return (${name}.on || (${name}.on = globalThis[Symbol.for(${JSON.stringify(SWITCH)})]))?.(id); }`,
    asking: (id) => `${name}(${id})`,
  };
}

/** How long a break may take: this many times as long as the same thing ran with nothing broken, and never less than `floor` milliseconds. */
interface Deadline {
  readonly factor: number;
  readonly floor: number;
}

/** The milliseconds a break may take under `deadline`, given how long the same thing ran with nothing broken: a whole run, or one case's clean attempt. */
function deadlineAfter({ factor, floor }: Deadline, unbroken: number): number {
  return Math.max(floor, Math.ceil(unbroken * factor));
}

/**
 * How many break attempts one closing clean attempt vouches for, in a case
 * planned `breaks` of them. A run that stalls loses the attempts since the last
 * clean one, so a larger group loses more to each stall, and a smaller one runs
 * more clean attempts: a stall loses at most eight or a sixteenth of the case's
 * breaks, and a case of many breaks closes sixteen times at most.
 */
function groupOf(breaks: number): number {
  return Math.max(8, Math.ceil(breaks / 16));
}

/** How many closing clean attempts a case planned `breaks` of them runs at most. */
function closingsOf(breaks: number): number {
  return Math.ceil(breaks / groupOf(breaks));
}

/** How many attempts follow a case's first clean one at most: each of its `breaks`, and the closing clean ones. */
function repeatsOf(breaks: number): number {
  return breaks + closingsOf(breaks);
}

/** What `proves` hands the runner: the test file by its real path, where the lines go, each case's breaks by its recorded name, and the deadline a break attempt has. */
interface BreakPlan {
  readonly file: string;
  readonly out: string;
  readonly cases: Readonly<Record<string, readonly number[]>>;
  readonly deadline: Deadline;
}

/**
 * One line a seam writes: a break reached outside any attempt, how many
 * cases the file's collection planned, a break attempt begun, a clean attempt, the first or a closing `control` one, with
 * the breaks it hit, a break attempt ended, a case failed `late`, and the
 * milliseconds a case's next attempt waits for
 * the runner's own limit on one the seam stopped, in which the run writes
 * nothing, then `0` once that wait is over. Only Vitest still holds an
 * attempt its seam stopped, so only that seam writes `waits`. `skipped` is an attempt the test skipped itself, and `hung` a break
 * attempt the seam stopped at its deadline.
 */
type AttemptLine =
  | { readonly outside: number }
  | { readonly planned: number }
  | { readonly name: string; readonly repeat: number; readonly break: number; readonly begun: true }
  | { readonly name: string; readonly repeat: number; readonly control?: true; readonly hit: readonly number[]; readonly failed: boolean; readonly skipped?: true }
  | { readonly name: string; readonly repeat: number; readonly break: number; readonly reached: boolean; readonly failed: boolean; readonly skipped?: true; readonly hung?: true; readonly error?: string; readonly message?: string; readonly stack?: string }
  /** The case failed where no attempt's line says so: after a closing one ended, or at any point by code an attempt that had ended left behind. Neither the group closed last nor the one open now is judged. */
  | { readonly name: string; readonly late: true }
  | { readonly name: string; readonly waits: number };

/** The attempt open now: clean, first or closing, one break's, one that runs nothing, or one the plan does not judge. */
type Attempt =
  | { readonly kind: 'clean' | 'control'; readonly hit: Set<number>; readonly errors: number }
  | { readonly kind: 'break'; readonly id: number; reached: boolean; hung?: true; readonly errors: number }
  | { readonly kind: 'vacant' }
  | { readonly kind: 'other' };

/** One planned case in a seam: its breaks in plan order, what its clean attempt hit, and how far it got. */
interface PlannedCase {
  readonly name: string;
  readonly breaks: readonly number[];
  hit?: ReadonlySet<number>;
  /** Whether a clean attempt, the first or a closing one, failed or skipped: no later break is tried. */
  cleanFailed?: boolean;
  /** Milliseconds the clean attempt's test function ran, which a break attempt's deadline is scaled from. */
  took?: number;
  tried: number;
  /** How many break attempts ran since the last clean one: any owes a closing clean attempt. */
  open: number;
}

/** The attempt a planned case runs after its first clean one: the next break that one reached, clean again once a group of them ran or none is left, and vacant when nothing is owed. `errors` is how many the case holds as it opens. */
function attemptAfter(own: PlannedCase, errors: number): Attempt {
  while (own.cleanFailed !== true && own.open < groupOf(own.breaks.length) && own.tried < own.breaks.length) {
    const id = own.breaks[own.tried++]!;
    if (own.hit?.has(id) !== true) continue;
    own.open += 1;
    return { kind: 'break', id, reached: false, errors };
  }
  if (own.open === 0) return { kind: 'vacant' };
  own.open = 0;
  return { kind: 'control', hit: new Set(), errors };
}

/** How an attempt ended as its runner holds it: whether it failed or was skipped by the test itself, and the first thing it threw. */
interface AttemptEnd {
  readonly failed: boolean;
  readonly skipped: boolean;
  readonly thrown?: unknown;
}

/** The serializable fields from a runner's first thrown value. */
function errorFields(thrown: unknown): { name?: string; message?: string; stack?: string } {
  const first = thrown as { name?: unknown; message?: unknown; stack?: unknown } | null | undefined;
  const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
  const name = text(first?.name);
  const message = text(first?.message);
  const stack = text(first?.stack);
  return {
    ...(name === undefined ? {} : { name }),
    ...(message === undefined ? {} : { message }),
    ...(stack === undefined ? {} : { stack }),
  };
}

/** The line an attempt of `own` ends in, undefined for one that judges nothing. A clean one settles what the case tries next. */
function lineOfEnd(own: PlannedCase, ended: Attempt, repeat: number, { failed, skipped, thrown }: AttemptEnd): AttemptLine | undefined {
  const name = own.name;
  if (ended.kind === 'clean' || ended.kind === 'control') {
    if (ended.kind === 'clean') own.hit = ended.hit;
    own.cleanFailed = failed || skipped;
    return { name, repeat, ...(ended.kind === 'control' ? { control: true } : {}), hit: [...ended.hit], failed, ...(skipped ? { skipped } : {}) };
  }
  if (ended.kind !== 'break') return undefined;
  const { name: error, message, stack } = errorFields(thrown);
  return {
    name,
    repeat,
    break: ended.id,
    reached: ended.reached,
    failed,
    ...(skipped ? { skipped } : {}),
    ...(ended.hung === true ? { hung: ended.hung } : {}),
    ...(error === undefined ? {} : { error }),
    ...(message === undefined ? {} : { message }),
    ...(stack === undefined ? {} : { stack }),
  };
}

/** Whether `file`, a test file as its runner names it, is the one `plan` asks about. The native call, as `physical` makes when `proves` names the file: only it corrects case. */
function asks(plan: BreakPlan, file: string | undefined): boolean {
  try {
    return file !== undefined && fs.realpathSync.native(file) === plan.file;
  } catch {
    return false;
  }
}

/** What the test is failed with when a seam stops its break attempt at the deadline. */
function hungAfter(milliseconds: number): Error {
  return new Error(`variance proves: the test was still running ${milliseconds} ms into its attempt under a break, past the deadline its attempt with nothing broken gives, so it was stopped as hung`);
}

/** Stop a break's `attempt` as hung once it has run past the deadline its case's clean attempt, which `took` so many milliseconds, gives: `stop` is handed the error to fail it with and how long it ran. Gives how to call that off as the attempt settles. */
function stopHung(deadline: Deadline, took: number, attempt: Extract<Attempt, { kind: 'break' }>, stop: (error: Error, after: number) => void): () => void {
  const after = deadlineAfter(deadline, took);
  const timer = clock.setTimeout(() => {
    attempt.hung = true;
    stop(hungAfter(after), after);
  }, after);
  return () => clock.clearTimeout(timer);
}

/** Whether a test function's result is a promise to wait on. */
function thenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as { then?: unknown } | null)?.then === 'function';
}

/**
 * Where a seam runs an attempt's test function: its code keeps the attempt
 * through every wait, so what it still runs once stopped stays under its own
 * break, not the one open then. Code an attempt that ended on its own left
 * behind is charged to the attempt open when it runs, where the closing
 * attempt's hits can see it.
 */
function ownersOf(board: Board): async.AsyncLocalStorage<Attempt> {
  const owner = new async.AsyncLocalStorage<Attempt>();
  board.owner = () => {
    const started = owner.getStore();
    return started?.kind === 'break' && started.hung === true ? started : undefined;
  };
  return owner;
}

/** The plan this process read, how it writes a line, the attempt a seam has open, and the attempt whose code runs now, where a seam can tell. */
interface Board {
  readonly plan: BreakPlan;
  readonly write: (line: AttemptLine) => void;
  attempt: Attempt | undefined;
  /** The stopped attempt the running code was started in, read before `attempt`: code an attempt still runs after it was stopped is charged to it. */
  owner?: () => Attempt | undefined;
}

/** Where this process keeps the boards it made, by the plan they read. */
const BOARDS = Symbol.for('variance-authority.proves.boards');

// On the global, not in this module: a process may load two copies of it — the built one the runner and the preload require, and a source one a test of this repository imports — and a second switch would hide the first.
const made = ((globalThis as Record<symbol, unknown>)[BOARDS] ??= new Map<string, Board>()) as Map<string, Board>;

/**
 * The board for the plan `env` names, or undefined when it names none.
 * Reading the plan installs the switch, so a break reached before a seam opens
 * an attempt, or in a process that opens none, is named as reached outside any.
 */
function switchboard(env: NodeJS.ProcessEnv = process.env): Board | undefined {
  const named = env[PLAN_VARIABLE];
  if (named === undefined || named === '') return undefined;
  const held = made.get(named) ?? boardOf(named);
  made.set(named, held);
  return held;
}

function boardOf(named: string): Board {
  const plan = JSON.parse(fs.readFileSync(named, 'utf8')) as BreakPlan;
  const board: Board = { plan, write: lineWriter(plan.out), attempt: undefined };
  const outside = new Set<number>();
  (globalThis as Record<symbol, unknown>)[Symbol.for(SWITCH)] = (id: number): boolean => {
    const attempt = board.owner?.() ?? board.attempt;
    if (attempt === undefined) {
      if (!outside.has(id)) board.write({ outside: id });
      outside.add(id);
      return false;
    }
    if (attempt.kind === 'clean' || attempt.kind === 'control') attempt.hit.add(id);
    if (attempt.kind !== 'break' || attempt.id !== id) return false;
    attempt.reached = true;
    return true;
  };
  return board;
}

/** A writer of one JSON line a call, to a file of this process's own in `directory`, so no two processes interleave a line. `linesOf` reads it back. */
function lineWriter<Line = AttemptLine>(directory: string): (line: Line) => void {
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `${process.pid}-${crypto.randomUUID()}.jsonl`);
  return (line) => fs.appendFileSync(file, `${JSON.stringify(line)}\n`);
}

/** The lines one file of them holds, in order; a line cut short by a stopped run says nothing. */
function linesOf<Line = AttemptLine>(text: string): Line[] {
  const lines: Line[] = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    try {
      lines.push(JSON.parse(line) as Line);
    } catch {
      // Cut short as the run was stopped.
    }
  }
  return lines;
}

// `proves` requires this first in every Node process a shared run starts, so a process that opens no attempt, such as one a case starts, still has the switch. Without the plan it installs nothing, so served code runs as written.
switchboard();

export = { PLAN_VARIABLE, SWITCH, askerIn, deadlineAfter, groupOf, repeatsOf, attemptAfter, errorFields, lineOfEnd, asks, now, stopHung, thenable, ownersOf, switchboard, lineWriter, linesOf };
