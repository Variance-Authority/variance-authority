// compass: variance-authority.reach
/**
 * The runner's half of a case repeated once per break: `variance proves` serves
 * a file with every planned break behind a switch, and names in the
 * environment which breaks each case is to be tried with. Each planned case
 * runs once clean, then once per break its clean attempt reached, that break's
 * switch on for that attempt alone, then clean again, so a case that carries
 * what one attempt left into the next is told apart. What each attempt did
 * goes out as one line of JSON as it ends, so a run stopped halfway still says
 * what it got to, and `linesOf` reads them back. A test of the file the plan
 * names no break for is skipped: another run tries it, or no break needs it.
 *
 * CommonJS for the reason `case-owner.cts` is: the Vitest runner module this
 * package generates requires it, and nothing there is transformed. `proves`
 * also requires it first in every Node process the run starts, where it
 * installs the switch as it loads: a process that opens no attempt, such as
 * one a case starts, names each break it reaches as reached outside any.
 * Without the environment it installs nothing, and the switch is undefined, so
 * served code behaves as written.
 */

import fs = require('node:fs');
import path = require('node:path');
import crypto = require('node:crypto');

/** The environment that names the plan file. */
const PLAN_VARIABLE = 'VARIANCE_AUTHORITY_BREAKS';

/** The global the served code asks whether its break is on: `globalThis[Symbol.for(SWITCH)]?.(id)`. */
const SWITCH = 'variance-authority.proves.break';

/** What `proves` hands the runner: the test file by its real path, where the lines go, and each case's breaks by its recorded name. */
interface BreakPlan {
  readonly file: string;
  readonly out: string;
  readonly cases: Readonly<Record<string, readonly number[]>>;
}

/**
 * One line the runner writes: a break reached outside any attempt, how many
 * cases the file's collection planned, a break attempt begun, a clean attempt, the first or the closing `control` one, with
 * the breaks it hit, and a break attempt ended. `skipped` is an attempt the
 * test skipped itself.
 */
type AttemptLine =
  | { readonly outside: number }
  | { readonly planned: number }
  | { readonly name: string; readonly repeat: number; readonly break: number; readonly begun: true }
  | { readonly name: string; readonly repeat: number; readonly control?: true; readonly hit: readonly number[]; readonly failed: boolean; readonly skipped?: true }
  | { readonly name: string; readonly repeat: number; readonly break: number; readonly reached: boolean; readonly failed: boolean; readonly skipped?: true; readonly message?: string; readonly stack?: string };

/** A test as the runner hands it here: only what is read. */
interface Task {
  readonly type?: string;
  readonly tasks?: readonly Task[];
  readonly concurrent?: boolean;
  readonly fails?: boolean;
  repeats?: number;
  /** A file task's own path. */
  readonly filepath?: string;
  readonly file?: { readonly filepath?: string };
  readonly result?: { state?: string; pending?: boolean; note?: string; errors?: { message?: unknown; stack?: unknown }[] | undefined };
}

/** One planned case in this worker: its breaks in plan order, what its clean attempt hit, and how far it got. */
interface Planned {
  readonly name: string;
  readonly breaks: readonly number[];
  hit?: ReadonlySet<number>;
  cleanFailed?: boolean;
  tried: number;
  /** Whether a break attempt ran, and so a closing clean attempt is owed, and whether it has run. */
  broken: boolean;
  controlled: boolean;
}

/** The attempt running now: clean, first or closing, one break's, one that runs nothing, or one this file does not judge. */
type Attempt =
  | { readonly kind: 'clean' | 'control'; readonly hit: Set<number>; readonly errors: number }
  | { readonly kind: 'break'; readonly id: number; reached: boolean; readonly errors: number }
  | { readonly kind: 'vacant' }
  | { readonly kind: 'other' };

/** The hooks this process made, by the plan they read, so the runner module and the preload share one switch. */
const made = new Map<string, Hooks>();

type Hooks = ReturnType<typeof hooksOf>;

/**
 * The hooks the runner calls, or undefined when no plan is named. Reading the
 * plan installs the switch, so a break the file reaches as it loads is heard,
 * and named as reached outside any attempt.
 */
function caseBreaks(env: NodeJS.ProcessEnv = process.env): Hooks | undefined {
  const named = env[PLAN_VARIABLE];
  if (named === undefined || named === '') return undefined;
  const held = made.get(named) ?? hooksOf(named);
  made.set(named, held);
  return held;
}

function hooksOf(named: string) {
  const plan = JSON.parse(fs.readFileSync(named, 'utf8')) as BreakPlan;
  const lines = path.join(plan.out, `${process.pid}-${crypto.randomUUID()}.jsonl`);
  const write = (line: AttemptLine): void => fs.appendFileSync(lines, `${JSON.stringify(line)}\n`);
  const planned = new WeakMap<object, Planned>();
  const outside = new Set<number>();
  let attempt: Attempt | undefined;
  (globalThis as Record<symbol, unknown>)[Symbol.for(SWITCH)] = (id: number): boolean => {
    if (attempt === undefined) {
      if (!outside.has(id)) write({ outside: id });
      outside.add(id);
      return false;
    }
    if (attempt.kind === 'clean' || attempt.kind === 'control') attempt.hit.add(id);
    if (attempt.kind !== 'break' || attempt.id !== id) return false;
    attempt.reached = true;
    return true;
  };
  const real = (file: string | undefined): string | undefined => {
    try {
      return file === undefined ? undefined : fs.realpathSync(file);
    } catch {
      return undefined;
    }
  };
  const errorsOf = (test: Task): number => test.result?.errors?.length ?? 0;
  const skippedIn = (result: Task['result']): boolean => result?.state === 'skip' || result?.pending === true;
  return {
    /**
     * Give each planned case a repeat per break and one to close on, and say
     * how many there are. A concurrent case is declined, and so is one in a
     * concurrent suite, which runs beside its siblings, since one switch
     * cannot tell two cases apart; so are a case expected to fail and one the
     * project repeats itself. Gives, per file of the plan, the names of the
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
          if (breaks === undefined || breaks.length === 0 || beside || task.concurrent === true || task.fails === true || (task.repeats ?? 0) > 0) {
            unplanned.add(name);
            return;
          }
          task.repeats = breaks.length + 1;
          planned.set(task, { name, breaks, tried: 0, broken: false, controlled: false });
          count += 1;
        };
        visit(file, false);
        write({ planned: count });
        shut.push({ file, unplanned });
      }
      return shut;
    },
    /** Open an attempt: the first clean, each later one with the next break the clean attempt reached, then clean once more. */
    begin(test: Task, { retry, repeats }: { retry: number; repeats: number }): void {
      const own = planned.get(test);
      if (own === undefined || retry > 0) {
        attempt = { kind: 'other' };
        return;
      }
      if (repeats === 0) {
        attempt = { kind: 'clean', hit: new Set(), errors: errorsOf(test) };
        return;
      }
      while (own.cleanFailed !== true && own.tried < own.breaks.length) {
        const id = own.breaks[own.tried++]!;
        if (own.hit?.has(id) !== true) continue;
        write({ name: own.name, repeat: repeats, break: id, begun: true });
        own.broken = true;
        attempt = { kind: 'break', id, reached: false, errors: errorsOf(test) };
        return;
      }
      if (own.broken && !own.controlled) {
        own.controlled = true;
        attempt = { kind: 'control', hit: new Set(), errors: errorsOf(test) };
        return;
      }
      attempt = { kind: 'vacant' };
    },
    /** Whether the attempt open now runs nothing: the clean attempt failed, or no break or closing attempt is left. */
    vacant(): boolean {
      return attempt?.kind === 'vacant';
    },
    /** Close the attempt: say how it ended, and leave a break's failure out of the case's result so the next attempt runs as the first did. */
    end(test: Task, { repeats }: { repeats: number }): void {
      const own = planned.get(test);
      const ended = attempt;
      attempt = undefined;
      if (own === undefined || ended === undefined) return;
      const result = test.result;
      if (ended.kind === 'clean' || ended.kind === 'control') {
        const failed = result?.state === 'fail' || errorsOf(test) > ended.errors;
        // A skip ends the case: the runner runs no later attempt of it.
        const skipped = skippedIn(result);
        if (ended.kind === 'clean') {
          own.hit = ended.hit;
          own.cleanFailed = failed || skipped;
        }
        write({ name: own.name, repeat: repeats, ...(ended.kind === 'control' ? { control: true } : {}), hit: [...ended.hit], failed, ...(skipped ? { skipped } : {}) });
        return;
      }
      if (ended.kind !== 'break' || result === undefined) return;
      const failed = result.state === 'fail' || errorsOf(test) > ended.errors;
      const skipped = skippedIn(result);
      const first = result.errors?.[ended.errors];
      const text = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);
      const message = text(first?.message);
      const stack = text(first?.stack);
      write({
        name: own.name,
        repeat: repeats,
        break: ended.id,
        reached: ended.reached,
        failed,
        ...(skipped ? { skipped } : {}),
        ...(message === undefined ? {} : { message }),
        ...(stack === undefined ? {} : { stack }),
      });
      // A skip under a break is the break's too, so the next attempt runs.
      result.errors?.splice(ended.errors);
      if (result.errors?.length === 0) result.errors = undefined;
      result.state = 'pass';
      delete result.pending;
      delete result.note;
    },
  };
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

caseBreaks();

export = { PLAN_VARIABLE, SWITCH, caseBreaks, linesOf };
