// compass: variance-authority.reach
/**
 * The switch every break of a shared run asks, and the lines its attempts end
 * in, for any runner's seam: the seam opens an attempt, the switch turns that
 * attempt's break on alone, and `linesOf` reads the lines back. CommonJS for
 * the reason `case-owner.cts` is: a runner module and `--require` load it.
 */

import fs = require('node:fs');
import path = require('node:path');
import crypto = require('node:crypto');

/** The environment that names the plan file. */
const PLAN_VARIABLE = 'VARIANCE_AUTHORITY_BREAKS';

/** The global the served code asks whether its break is on: `globalThis[Symbol.for(SWITCH)]?.(id)`. */
const SWITCH = 'variance-authority.proves.break';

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
 * the breaks it hit, a break attempt ended, and a case that failed after a
 * closing attempt ended, and the milliseconds a case's next attempt waits for
 * the runner's own limit on one the seam stopped, in which the run writes
 * nothing, then `0` once that wait is over. Only the Vitest seam stops an
 * attempt its runner still holds, so only it writes `waits`. `skipped` is an attempt the test skipped itself, and `hung` a break
 * attempt the seam stopped at its deadline.
 */
type AttemptLine =
  | { readonly outside: number }
  | { readonly planned: number }
  | { readonly name: string; readonly repeat: number; readonly break: number; readonly begun: true }
  | { readonly name: string; readonly repeat: number; readonly control?: true; readonly hit: readonly number[]; readonly failed: boolean; readonly skipped?: true }
  | { readonly name: string; readonly repeat: number; readonly break: number; readonly reached: boolean; readonly failed: boolean; readonly skipped?: true; readonly hung?: true; readonly error?: string; readonly message?: string; readonly stack?: string }
  | { readonly name: string; readonly late: true }
  | { readonly name: string; readonly waits: number };

/** The attempt open now: clean, first or closing, one break's, one that runs nothing, or one the plan does not judge. */
type Attempt =
  | { readonly kind: 'clean' | 'control'; readonly hit: Set<number>; readonly errors: number }
  | { readonly kind: 'break'; readonly id: number; reached: boolean; hung?: true; readonly errors: number }
  | { readonly kind: 'vacant' }
  | { readonly kind: 'other' };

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
  const lines = path.join(plan.out, `${process.pid}-${crypto.randomUUID()}.jsonl`);
  const board: Board = { plan, write: (line) => fs.appendFileSync(lines, `${JSON.stringify(line)}\n`), attempt: undefined };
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

/** The lines one file of them holds, in order; a line cut short by a stopped run says nothing. */
function linesOf(text: string): AttemptLine[] {
  const lines: AttemptLine[] = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    try {
      lines.push(JSON.parse(line) as AttemptLine);
    } catch {
      // Cut short as the run was stopped.
    }
  }
  return lines;
}

// `proves` requires this first in every Node process a shared run starts, so a process that opens no attempt, such as one a case starts, still has the switch. Without the plan it installs nothing, so served code runs as written.
switchboard();

export = { PLAN_VARIABLE, SWITCH, deadlineAfter, groupOf, closingsOf, switchboard, linesOf };
