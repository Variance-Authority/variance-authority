import { resolve } from 'node:path';
import { countOf, offsetOf, type Flags, type Unknown } from './args.js';
import { OperatorError } from './exit.js';
import { PLACEHOLDER } from './placeholder.js';

/**
 * `variance ask` on the command line: argv into the shape one question takes.
 *
 * Its own module beside `parseSelectArgs` and the rest, because this one command
 * carries every argument every question takes — it is the whole MCP tool set
 * behind one word, and the list grows whenever a tool does. In the middle of the
 * config-shaped parser that list is the longest thing in the file and says the
 * least about how commands are parsed.
 *
 * Nothing here decides which arguments a question actually accepts. That is read
 * off each tool's own schema in `commands/asking.ts`, so a flag typed at the
 * wrong question is refused by the tool that does not take it rather than by a
 * second list kept here.
 */

/**
 * The relation arguments, and the surface they are asked on.
 *
 * Read as one set rather than seven statements, because they are one idea: the
 * relation is the *name* of the flag, so a caller cannot pair a relation with
 * the wrong anchor and no word of `--query` has to be read as syntax. Carried by
 * property, as the tools' schemas name them.
 */
const PLACING = ['under', 'above', 'inside', 'beside', 'leftOf', 'rightOf', 'on'] as const;

/**
 * The sets `discover` crosses, and the sets it takes out.
 *
 * Carried as typed, like the relations above: a list among them is split on
 * commas where the tool's schema says it is a list, so this file keeps no
 * second account of which is which.
 */
export const CROSSING = [
  'imports',
  'declares',
  'path',
  'text',
  'exceptFrom',
  'exceptTo',
  'exceptImports',
  'exceptDeclares',
  'exceptPath',
] as const;

/** The `ask` flags whose value is one regular expression, read off how each is spelled in a synopsis. */
export const PATTERNED: ReadonlySet<string> = new Set(
  Object.entries(PLACEHOLDER).flatMap(([property, spelled]) =>
    spelled === '<regex>' || spelled === '<pattern>' ? [flagOf(property)] : []),
);

/** `--imports`, `--declares`, `--path`, `--text` and their `--except-` twins, by property. */
export type Crossing = { readonly [Property in (typeof CROSSING)[number]]?: string };

/** The crossing flags off anything that carries them, and nothing else. */
export function crossingOf(carrier: Crossing): Crossing {
  return Object.fromEntries(CROSSING.flatMap((property) => {
    const value = carrier[property];
    return value === undefined ? [] : [[property, value] as const];
  }));
}

function flagOf(property: string): string {
  return `--${property.replace(/[A-Z]/g, (upper) => `-${upper.toLowerCase()}`)}`;
}

function carried(flags: Flags, properties: readonly string[]): Readonly<Record<string, string>> {
  return Object.fromEntries(
    properties.flatMap((property) => {
      const value = flags.values.get(flagOf(property));
      return value === undefined ? [] : [[property, value] as const];
    }),
  );
}

export interface ParsedAsk extends Crossing {
  readonly command: 'ask';
  readonly config: string;
  /**
   * The question, as the first positional. Absent lists the questions.
   *
   * A positional rather than `--question`, because the whole point of this
   * command is that an agent with a shell can reach the answers an MCP client
   * reaches, and `variance ask describe --subject story:card` is the shape
   * that reads like the sentence somebody meant.
   */
  readonly question?: string;
  /** Each flag no question takes, named beside the answer by the question it was typed at. */
  readonly unknown?: readonly Unknown[];
  readonly subject?: string;
  /** `--subjects <id>[,...]`: the plural argument `changelog` takes, not `--subject`. */
  readonly subjects?: readonly string[];
  readonly component?: string;
  readonly rule?: string;
  readonly shape?: string;
  /** `--claims <path>`: the declaration `adjudicate` reads, for the question of the same name. */
  readonly claims?: string;
  /** `--test <id>`: which test, for the questions about a suite still running. */
  readonly test?: string;
  readonly state?: string;
  /** `--build <id>`: a review build, for the question about what reviewers decided. */
  readonly build?: string;
  readonly file?: string;
  /** The importing file whose binding use lines to read. */
  readonly consumer?: string;
  /** `--element <name>`: whose recorded rows `describe` prints, by component, tag, role, name, text, attribute value or path. */
  readonly element?: string;
  /** `--files <path>[,...]`: the files `orient` reads the graph around, as paths from the root. */
  readonly files?: readonly string[];
  /** `--area <id>`: the page of the code map `orient` prints, as its id (`4.1`). */
  readonly area?: string;
  /** `--since <window>`: how far back `concurrent` counts work as active, such as `2h`. */
  readonly since?: string;
  /** `--roles <folder>`: what each file under it is for, as `orient` reads the code map's roles (`.` for every file). */
  readonly roles?: string;
  /** `--declarations`: every reached declaration entry in file orientation. */
  readonly declarations?: boolean;
  /** `--budget <tokens|none>`: override the default source-answer limit for `orient` line requests. */
  readonly budget?: number | 'none';
  /** `--name <name>`: an exported name, matched exactly, for `symbol` and `uses`, and for `symbol` several as `a,b`; a test's name or a word of it, for `test-composition` and `test-claims`. */
  readonly name?: string;
  /** `--line <file>:<line>`: a line that uses the name, for `symbol` to order its declarations by the tests that ran it. */
  readonly line?: string;
  /** `--package <name>`: a workspace package, for `entrypoint` and to narrow `symbol` and `uses`. */
  readonly package?: string;
  /** `--subpath <subpath>`: one import specifier a package's `exports` map opens, for `entrypoint`. */
  readonly subpath?: string;
  /** `--query <words>`: a description, for the questions that search names. */
  readonly query?: string;
  /** `--map <id>`: the candidate-file map page emitted by `search`. */
  readonly map?: string;
  /**
   * `--under`, `--above`, `--inside`, `--beside`, `--left-of`, `--right-of`:
   * the words naming what the thing sits by.
   *
   * The relation is the name of the flag rather than a value beside one, so
   * a reader cannot pair the two wrongly and nothing in `--query` has to be
   * read as syntax. Carried by property, as the tool's schema names them.
   */
  readonly under?: string;
  readonly above?: string;
  readonly inside?: string;
  readonly beside?: string;
  readonly leftOf?: string;
  readonly rightOf?: string;
  /** `--on <words>`: the surface a relation question is asked on. */
  readonly on?: string;
  /** `--from <path>`: a path to start at, for the questions that search names. Answers what it reaches. */
  readonly from?: string;
  /** `--to <path>`: a path to arrive at. Answers what reaches it, the other way along the imports. */
  readonly to?: string;
  /** `--changed-file <path>`: scan-root-relative paths, one per line, that ask for a new generation now. */
  readonly changedFile?: string;
  /** `--taint-file <path>`: addition-only declarative module edges. */
  readonly taintFile?: string;
  /** `--story`: when each execution's functions ran and what they were handed, for `ran`. */
  readonly story?: boolean;
  readonly limit?: number;
  /** `--offset <n>`: rows to skip, for a question that pages. */
  readonly offset?: number;
  /**
   * `--at <address>`: a running watcher to ask, instead of the last report.
   *
   * Not resolved here. The default is an environment variable, and reading
   * the environment is `dispatch`'s job — this file turns argv into a shape
   * and would otherwise be the second place a default lives.
   */
  readonly at?: string;
  /**
   * `--format json`: the answer as data rather than prose. Only `search` has a
   * shape to give; `text` is the default and is never carried.
   */
  readonly format?: 'json';
  /**
   * The words after the question, as typed: reports to read instead of the
   * configured one, more than one merged. Kept as typed so a question that
   * reads no report can refuse the word somebody wrote; `dispatch` resolves
   * them where it reads them.
   */
  readonly reports: readonly string[];
}

/** One question, its arguments, and the reports to answer it from. */
export function parseAskArgs(flags: Flags, config: string): ParsedAsk {
  // The first positional is the question and the rest are reports, which is
  // the same shape `report` already has with one word in front of it. A
  // `--question` flag would read as though the question were an option on
  // something else, and there is nothing else here.
  const [question, ...reports] = flags.positionals;
  const subjects = (flags.values.get('--subjects') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value !== '');
  const subject = flags.values.get('--subject');
  const component = flags.values.get('--component');
  const rule = flags.values.get('--rule');
  const shape = flags.values.get('--shape');
  const claims = flags.values.get('--claims');
  const test = flags.values.get('--test');
  const state = flags.values.get('--state');
  const build = flags.values.get('--build');
  const file = flags.values.get('--file');
  const consumer = flags.values.get('--consumer');
  const element = flags.values.get('--element');
  const files = (flags.values.get('--files') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value !== '');
  const area = flags.values.get('--area');
  const since = flags.values.get('--since');
  const roles = flags.values.get('--roles');
  const name = flags.values.get('--name');
  const line = flags.values.get('--line');
  const pkg = flags.values.get('--package');
  const subpath = flags.values.get('--subpath');
  const query = flags.values.get('--query');
  const map = flags.values.get('--map');
  const from = flags.values.get('--from');
  const over = flags.values.get('--over');
  const after = flags.values.get('--after');
  const to = flags.values.get('--to');
  const changedFile = flags.values.get('--changed-file');
  const taintFile = flags.values.get('--taint-file');
  const story = flags.present.has('--story');
  const limit = countOf(flags.values.get('--limit'), 'rows to show');
  const saidBudget = flags.values.get('--budget');
  const budget = saidBudget === 'none' ? 'none' : countOf(saidBudget, 'tokens to pack', '--budget');
  const offset = offsetOf(flags.values.get('--offset'));
  const at = flags.values.get('--at');
  const format = flags.values.get('--format') ?? 'text';
  if (format !== 'text' && format !== 'json') {
    throw new OperatorError(`--format must be text or json, not \`${format}\``);
  }

  return {
    command: 'ask',
    config,
    ...(question !== undefined ? { question } : {}),
    // `next` counts the question among the positionals; here it counts reports.
    ...(flags.unknown.length > 0
      ? { unknown: flags.unknown.map((entry) => (entry.next === undefined ? entry : { ...entry, next: entry.next - 1 })) }
      : {}),
    ...(subject !== undefined ? { subject } : {}),
    ...(subjects.length > 0 ? { subjects } : {}),
    ...(component !== undefined ? { component } : {}),
    ...(rule !== undefined ? { rule } : {}),
    ...(shape !== undefined ? { shape } : {}),
    ...(claims !== undefined ? { claims: resolve(claims) } : {}),
    ...(test !== undefined ? { test } : {}),
    ...(state !== undefined ? { state } : {}),
    ...(build !== undefined ? { build } : {}),
    ...(file !== undefined ? { file } : {}),
    ...(consumer !== undefined ? { consumer } : {}),
    ...(element !== undefined ? { element } : {}),
    ...(files.length > 0 ? { files } : {}),
    ...(area !== undefined ? { area } : {}),
    ...(since !== undefined ? { since } : {}),
    ...(roles !== undefined ? { roles } : {}),
    ...(flags.present.has('--declarations') ? { declarations: true } : {}),
    ...(budget !== undefined ? { budget } : {}),
    ...(name !== undefined ? { name } : {}),
    ...(line !== undefined ? { line } : {}),
    ...(pkg !== undefined ? { package: pkg } : {}),
    ...(subpath !== undefined ? { subpath } : {}),
    ...(query !== undefined ? { query } : {}),
    ...(map !== undefined ? { map } : {}),
    ...carried(flags, PLACING),
    ...(from !== undefined ? { from } : {}),
    ...(over !== undefined ? { over } : {}),
    ...(after !== undefined ? { after } : {}),
    ...(to !== undefined ? { to } : {}),
    ...carried(flags, CROSSING),
    ...(changedFile !== undefined ? { changedFile: resolve(changedFile) } : {}),
    ...(taintFile !== undefined ? { taintFile: resolve(taintFile) } : {}),
    ...(story ? { story: true as const } : {}),
    ...(limit !== undefined ? { limit } : {}),
    ...(offset !== undefined ? { offset } : {}),
    ...(at !== undefined ? { at } : {}),
    ...(format === 'json' ? { format } : {}),
    reports,
  };
}
