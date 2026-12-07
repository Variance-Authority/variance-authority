// compass: variance-authority.reach
/**
 * The runner's half of a case repeated once per break: `variance proves` serves
 * a file with every planned break behind a switch, and names in the
 * environment which breaks each case is to be tried with. Each planned case
 * runs once clean, then once per break its clean attempt reached, that break's
 * switch on for that attempt alone; what each attempt did goes out as one line
 * of JSON as it ends, so a run stopped halfway still says what it got to.
 *
 * CommonJS for the reason `case-owner.cts` is: the Vitest runner module this
 * package generates requires it, and nothing there is transformed. Without the
 * environment it is never required, and the switch is undefined, so served
 * code behaves as written.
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

/** One line the runner writes. */
type AttemptLine =
  | { readonly outside: number }
  | { readonly name: string; readonly repeat: number; readonly break: number; readonly begun: true }
  | { readonly name: string; readonly repeat: 0; readonly hit: readonly number[]; readonly failed: boolean }
  | { readonly name: string; readonly repeat: number; readonly break: number; readonly reached: boolean; readonly failed: boolean; readonly message?: string; readonly stack?: string };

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
  readonly result?: { state?: string; errors?: { message?: unknown; stack?: unknown }[] | undefined };
}

/** One planned case in this worker: its breaks in plan order, what its clean attempt hit, and how far it got. */
interface Planned {
  readonly name: string;
  readonly breaks: readonly number[];
  hit?: ReadonlySet<number>;
  cleanFailed?: boolean;
  tried: number;
}

/** The attempt running now: clean, one break's, one that runs nothing, or one this file does not judge. */
type Attempt =
  | { readonly kind: 'clean'; readonly hit: Set<number>; readonly errors: number }
  | { readonly kind: 'break'; readonly id: number; reached: boolean; readonly errors: number }
  | { readonly kind: 'vacant' }
  | { readonly kind: 'other' };

/**
 * The hooks the runner calls, or undefined when no plan is named. Reading the
 * plan installs the switch, so a break the file reaches as it loads is heard,
 * and named as reached outside any attempt.
 */
function caseBreaks(env: NodeJS.ProcessEnv = process.env) {
  const named = env[PLAN_VARIABLE];
  if (named === undefined || named === '') return undefined;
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
    if (attempt.kind === 'clean') attempt.hit.add(id);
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
  return {
    /**
     * Give each planned case a repeat per break. A concurrent case is left as it
     * is, since one switch cannot tell two cases apart; so are a case expected to
     * fail and one the project repeats itself.
     */
    collected(files: readonly Task[], testName: (task: Task) => string): void {
      const visit = (task: Task): void => {
        task.tasks?.forEach(visit);
        if (task.type !== 'test' || task.concurrent === true || task.fails === true || (task.repeats ?? 0) > 0) return;
        const name = testName(task);
        const breaks = plan.cases[name];
        if (breaks === undefined || breaks.length === 0) return;
        task.repeats = breaks.length;
        planned.set(task, { name, breaks, tried: 0 });
      };
      for (const file of files) if (real(file.filepath) === plan.file) visit(file);
    },
    /** Open an attempt: the first clean, each later one with the next break the clean attempt reached. */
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
        attempt = { kind: 'break', id, reached: false, errors: errorsOf(test) };
        return;
      }
      attempt = { kind: 'vacant' };
    },
    /** Whether the attempt open now runs nothing: the clean attempt failed, or reached no break left. */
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
      if (ended.kind === 'clean') {
        const failed = result?.state === 'fail' || errorsOf(test) > ended.errors;
        own.hit = ended.hit;
        own.cleanFailed = failed;
        write({ name: own.name, repeat: 0, hit: [...ended.hit], failed });
        return;
      }
      if (ended.kind !== 'break' || result === undefined) return;
      const failed = result.state === 'fail' || errorsOf(test) > ended.errors;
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
        ...(message === undefined ? {} : { message }),
        ...(stack === undefined ? {} : { stack }),
      });
      result.errors?.splice(ended.errors);
      if (result.errors?.length === 0) result.errors = undefined;
      result.state = 'pass';
    },
  };
}

export = { PLAN_VARIABLE, SWITCH, caseBreaks };
