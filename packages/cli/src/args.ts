import { OperatorError } from './exit.js';
import { didYouMean } from '@variance-authority/core/nearest';
import { quoted } from './direct-call.js';

/**
 * The flag lexer: hyphens, `=`, `--`, and nothing about what any command means.
 *
 * Split out of `bin.ts` because the two halves fail differently and are read at
 * different times. The command table — which commands exist, which flags each
 * takes, what `USAGE` prints — is a statement about the product and stays where a
 * reader of the binary meets it. This file is the mechanical part: it is handed
 * the accepted set and reports what was typed, and every refusal it makes is
 * about *syntax*.
 *
 * The refusals are the reason this is hand-written at all, and the argument for
 * that is in `bin.ts` where the table it serves lives. What is worth restating
 * here is the one rule that makes the split safe: this file never decides what is
 * accepted. It is told, so a flag added to `PER_COMMAND` and nowhere else is
 * accepted, and a flag added here and nowhere else does not exist.
 */

export interface Flags {
  readonly values: Map<string, string>;
  /** Flags that appeared, valued or not. Lets `--all` be a boolean without a value. */
  readonly present: Set<string>;
  readonly positionals: readonly string[];
  /** Every value of a flag its command lists in {@link REPEATABLE}, in the order given; `values` holds the last. */
  readonly repeated: Map<string, readonly string[]>;
  /** The flags `accepted` lacks, kept rather than refused when the caller asked {@link readFlags} to. */
  readonly unknown: readonly Unknown[];
}

/** A flag the command does not take, as it was typed. */
export interface Unknown {
  readonly flag: string;
  /** The flag as typed, its value among it when given with `=`. */
  readonly typed: string;
  /**
   * Where among the positionals the word typed right after it went, when one
   * did: its value, or a word of its own, which only the command can tell.
   */
  readonly next?: number;
}

/**
 * Flags a command takes more than once, each time adding one more of a kind.
 *
 * Every other flag is refused when repeated. These are the exceptions because
 * their repetitions do not contradict: each `--where` and `--read` of
 * `covering` is a condition, and all of them hold; each `--file` and `--function` of `grow`
 * widens the area or what in it is touched; each `--name` of `story` is a case, and
 * all of them are compared; each `--session` of `coverage` is one more run set beside
 * the record; each `--file` of `janus` is one more file rolled back.
 */
export const REPEATABLE: Readonly<Record<string, ReadonlySet<string>>> = {
  coverage: new Set(['--session']),
  covering: new Set(['--read', '--where']),
  grow: new Set(['--file', '--function']),
  story: new Set(['--name']),
  layers: new Set(['--package', '--without', '--move']),
  janus: new Set(['--file']),
};

/**
 * Flags that stand alone, and the one list that says so.
 *
 * A flag missing from here is not refused — it is quietly treated as
 * value-taking, so `variance report --exit-zero-on-changes` consumes the next
 * argument or complains that nothing followed it. Exported because that failure
 * is invisible from the flag table: `PER_COMMAND` says a command accepts a flag
 * and cannot say whether it carries a value. `bin.test.ts` closes the gap by
 * reading `USAGE`, where a flag shown without a placeholder is a boolean by
 * definition.
 */
export const BOOLEAN = new Set([
  '--all',
  '--include-changed',
  '--baselines',
  '--marker',
  '--cleared',
  '--did-not-run',
  '--flakes',
  '--publish',
  '--in-package',
  '--hops',
  '--just-answer',
  '--no-git',
  '--wait',
  '--follow-ups',
  '--fast-index',
  '--whole-files',
  '--whole',
  '--repeats',
  '--growth',
  '--amplifiers',
  '--exit-zero-on-changes',
  '--embed-images',
  '--packages',
  '--coverage',
  '--fail-on-uncovered',
  '--fail-on-lost',
  '--bridges',
  '--fan-in',
  '--at-load',
  '--module-state', '--deferrable-imports',
  '--concurrent',
  '--as-base',
  '--story',
  '--declarations',
]);

/**
 * Whether these arguments ask for help rather than do anything.
 *
 * Here rather than in the parser because the question is entirely syntactic: no
 * command's flag table decides it, and the answer has to be the same for every
 * command or `--help` is a flag the operator has to look up per subcommand.
 *
 * It reads the line the way {@link readFlags} does rather than scanning it for a
 * word, because the two differ in the two places it matters. `--` ends flags, so
 * `variance accept -- --help` names a subject that starts with hyphens. And a
 * value-taking flag consumes what follows it, so `variance ask --query --help`
 * is a missing value — the refusal `readFlags` already writes — and not a
 * request for a synopsis.
 */
export function asksForHelp(argv: readonly string[], accepted: readonly string[]): boolean {
  let index = 0;

  while (index < argv.length) {
    const argument = argv[index] as string;
    index += 1;

    if (argument === '--') return false;
    if (argument === '--help' || argument === '-h') return true;
    if (!argument.startsWith('-')) continue;
    // An unknown flag takes no value, as in `readFlags`, which refuses it or
    // keeps it after this returns false.
    if (argument.includes('=') || BOOLEAN.has(argument) || !accepted.includes(argument)) continue;
    index += 1;
  }

  return false;
}

export function readFlags(
  argv: readonly string[],
  command: string,
  /** Every flag this command takes, global ones included. */
  accepted: readonly string[],
  /**
   * Appended to an unknown-flag refusal: the synopsis of *this* command.
   *
   * One line rather than the whole table, because the reader has already chosen
   * the command — and the reader who cannot skim past the other fourteen is the
   * one this tool is mostly read by.
   */
  usage: string,
  /**
   * `'keep'` returns a flag `accepted` lacks in {@link Flags.unknown}, with the
   * value that followed it, for a caller that answers past one; `'refuse'`
   * throws. The caller decides, because only it knows what ignoring costs.
   */
  unknownFlags: 'refuse' | 'keep' = 'refuse',
  /**
   * Flags whose value is one regular expression. A repeat of one is still
   * refused, and the refusal gives the alternation of the two values.
   */
  patterns: ReadonlySet<string> = new Set(),
): Flags {
  const values = new Map<string, string>();
  const present = new Set<string>();
  const positionals: string[] = [];
  const repeated = new Map<string, string[]>();
  const unknown: Unknown[] = [];

  let index = 0;
  let flagsEnded = false;

  while (index < argv.length) {
    const argument = argv[index] as string;
    index += 1;

    if (flagsEnded || !argument.startsWith('-')) {
      positionals.push(argument);
      continue;
    }

    if (argument === '--') {
      flagsEnded = true;
      continue;
    }

    const equals = argument.indexOf('=');
    const name = equals === -1 ? argument : argument.slice(0, equals);

    if (!accepted.includes(name) && unknownFlags === 'keep') {
      // The word after it stays a positional, and `next` says which: `--limt 5`
      // gives `5` as its value, `--verbose report.json` gives no value and a
      // report. Before the first positional the next word is the question.
      const next = argv[index];
      const valued = equals === -1 && positionals.length > 0 && next !== undefined && !next.startsWith('-');
      unknown.push({ flag: name, typed: argument, ...(valued ? { next: positionals.length } : {}) });
      continue;
    }
    if (!accepted.includes(name)) {
      // The synopsis names every accepted flag (`bin.test.ts` holds it to that),
      // so the refusal does not list them a second time.
      throw new OperatorError(
        `\`${name}\` is not a \`variance ${command}\` flag` +
          `${accepted.length === 0 ? '; it takes none' : ''}` +
          `${didYouMean(name, accepted)}\n\n${usage}`,
      );
    }
    const repeatable = REPEATABLE[command]?.has(name) === true;
    // Repeated flags are refused rather than last-wins: two contradicting
    // `--subjects` on one line means the operator believes one of them is in
    // force, and picking either silently makes half of those beliefs wrong.
    const twice = present.has(name) && !repeatable;
    if (twice && BOOLEAN.has(name)) throw new OperatorError(givenTwice(name));
    present.add(name);

    if (BOOLEAN.has(name)) {
      if (equals !== -1) throw new OperatorError(`\`${name}\` takes no value`);
      continue;
    }

    const inline = equals === -1 ? undefined : argument.slice(equals + 1);
    const value = inline ?? argv[index];

    // `-` alone is stdin, by the convention every shell tool shares, and never a flag.
    if (value === undefined || (inline === undefined && value.startsWith('-') && value !== '-')) {
      // A missing value is a mistake, not a request for the default.
      throw new OperatorError(`\`${name}\` needs a value; nothing followed it.`);
    }
    if (inline === undefined) index += 1;
    if (twice) throw new OperatorError(givenTwice(name, patterns.has(name) ? [values.get(name) ?? '', value] : []));
    values.set(name, value);
    // Not core's `append`: every command loads this file, and `bin-load.integration.test.ts` holds what `--version` loads.
    if (repeatable && repeated.get(name)?.push(value) === undefined) repeated.set(name, [value]);
  }

  return { values, present, positionals, repeated, unknown };
}

/** A backreference by number or name, or a named group: what changes meaning once two patterns are joined. */
const UNJOINABLE = /\\[1-9]|\\k<|\(\?<(?![=!])/u;

/**
 * The refusal of a repeated flag, with the one pattern that matches either value
 * when both are patterns. It says *either*: a second pattern may have meant both,
 * which no one pattern asks, and an empty one would match everything. A value
 * with a backreference or a named group gets none: joined, a number would count
 * the other value's groups, and a name could be declared twice.
 */
function givenTwice(name: string, patterns: readonly string[] = []): string {
  const refusal = `\`${name}\` was given more than once`;
  if (patterns.length === 0 || patterns.some((pattern) => pattern === '' || UNJOINABLE.test(pattern))) return refusal;
  const joined = patterns.map((pattern) => `(?:${pattern})`).join('|');
  return `${refusal}. It takes one regular expression; to match either, give \`${name} ${quoted(joined)}\``;
}

export function noPositionals(positionals: readonly string[], command: string): void {
  if (positionals.length > 0) {
    throw new OperatorError(
      `\`variance ${command}\` takes no positional arguments, and got ${positionals.join(', ')}`,
    );
  }
}

/**
 * Refuse `--suite` beside a flag that names the record by path: both say which
 * record, and honouring one would read or write where the operator did not look.
 */
export function oneRecord(suite: string | undefined, path: string | undefined, flag: string): void {
  if (suite !== undefined && path !== undefined) {
    throw new OperatorError(`\`--suite\` and \`${flag}\` both name the record; pass one`);
  }
}

/**
 * A count flag — `--limit`, `--workers` — and the caller says a count of what.
 *
 * Several commands take one, so the rule is here rather than restated in each:
 * `0` and `-1` are typos for a number somebody meant, and a value that parsed
 * as `NaN` and quietly became *all of them* is the reading worth refusing.
 */
export function countOf(value: string | undefined, of: string, flag = '--limit'): number | undefined {
  if (value === undefined) return undefined;

  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new OperatorError(
      `${flag} is how many ${of} and must be a positive whole number, not \`${value}\``,
    );
  }

  return Number(value);
}

/** `--offset`: how many rows a page skips, `0` included, as every paged command reads it. */
export function offsetOf(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new OperatorError(`--offset is how many rows to skip and must be a whole number, not \`${value}\``);
  }
  return Number(value);
}
