// compass: variance-authority.reach
import { statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { countOf, noPositionals, oneRecord, type Flags } from './args.js';
import { checkoutFile } from './checkout-file.js';
import { DEEP_TESTS } from './deep-tests.js';
import { OperatorError } from './exit.js';
import type { GrowClaim } from '@variance-authority/sense/test-selection';

/** `variance grow`: the area asked about, what in it the change touches, and the record it is read from. */
export interface ParsedGrow {
  readonly command: 'grow';
  /** The project root the run recorded against; defaults to the working directory. */
  readonly root: string;
  /** `--file`, repeated or comma separated, as the record spells each path. Empty under `--since` alone: the diff names the files. */
  readonly files: readonly string[];
  /** Each `--file` that is a folder in the checkout, `.` the project: its area is every recorded source file under it, said one row per function. */
  readonly scopes: readonly string[];
  /** `--function`, repeated: the declarations the change touches. Empty when no change is named and nothing is touched, or when the diff from `--since` says which. */
  readonly functions: readonly string[];
  /** `--since <ref>`: the regions the diff from there changed are the touched ones. */
  readonly since?: string;
  readonly suite?: string;
  readonly execution?: string;
  readonly format: 'text' | 'json';
  /** `--limit`: how many own tests each region to read names, and under a folder how many test files and files each `Not read:` line names; {@link DEEP_TESTS} when not said, as covering's Deep gap names. */
  readonly limit: number;
  /** `--entered-by <file>[:<name>]`: the test file, or its one case, whose cases' functions are the area, said as under a folder. */
  readonly enteredBy?: { readonly file: string; readonly name?: string };
  /** `--target <grade>`: under a folder, list only the scopes graded below it, worst first. */
  readonly target?: string;
  /** `--closes <id> --test <file>:<name> [--cites <file>:<line>]`: whether that test closes the region `grow` named by that id. */
  readonly closes?: GrowClaim;
}

/** The ladder of grades, lowest first, as the native reader spells it. */
const GRADES: readonly string[] = ['F', 'E', 'D', 'C', 'CC', 'CCC', 'B', 'BB', 'BBB', 'A', 'AA', 'AAA'];

/** How many functions an answer over a folder lists: a page an agent reads whole. `--limit` cuts names, never this. */
export const SCOPE_ROWS = 20;

/**
 * Parse `variance grow`. An area is needed, from `--file` or from the diff
 * `--since` reads; `--function` and `--since` both say what the change
 * touches, so they are alternatives.
 */
export function parseGrowArgs(flags: Flags): ParsedGrow {
  noPositionals(flags.positionals, 'grow');
  const root = resolve(flags.values.get('--root') ?? process.cwd());
  const paths = (flags.repeated.get('--file') ?? []).flatMap((raw) => raw.split(',')).filter((file) => file !== '').map((file) => checkoutFile(root, file, '--file'));
  // A folder is a scope, not a file: the checkout says which a path is.
  const isFolder = (path: string): boolean => statSync(join(root, path), { throwIfNoEntry: false })?.isDirectory() === true;
  const scopes = paths.filter(isFolder);
  const files = paths.filter((path) => !isFolder(path));
  const functions = (flags.repeated.get('--function') ?? []).filter((name) => name !== '');
  const since = flags.values.get('--since');
  if (since === '') throw new OperatorError('`--since` takes a ref, such as `origin/main`.');
  const enteredBy = enteredOf(flags, root, isFolder);
  if (enteredBy !== undefined && (paths.length > 0 || since !== undefined || functions.length > 0 || flags.values.has('--closes') || flags.values.has('--test') || flags.values.has('--cites'))) {
    throw new OperatorError('`--entered-by` lists the functions a test entered, with no file, folder or change named: `--file`, `--since`, `--function` and `--closes` with `--test` and `--cites` ask about a change.');
  }
  if (paths.length === 0 && since === undefined && enteredBy === undefined) {
    throw new OperatorError('grow needs `--file <path>`, `--since <ref>` or `--entered-by <test file>`: the files a change is in, the diff that names them, or the test whose functions to list.');
  }
  if (since !== undefined && functions.length > 0) {
    throw new OperatorError('`--since` and `--function` are alternatives: each says what the change touches, the diff by its lines and `--function` by name.');
  }
  if (scopes.length > 0 && (since !== undefined || functions.length > 0 || flags.values.has('--closes'))) {
    throw new OperatorError(`\`${scopes[0]}\` is a folder: \`grow\` lists its functions with no change named, so \`--since\`, \`--function\` and \`--closes\` take files.`);
  }
  if (scopes.length > 0 && files.length > 0) {
    throw new OperatorError(`\`${scopes[0]}\` is a folder and \`${files[0]}\` a file: \`grow\` lists the functions under folders, or answers about files, one at a time.`);
  }
  const format = flags.values.get('--format') ?? 'text';
  if (format !== 'text' && format !== 'json') throw new OperatorError(`--format must be text or json, not \`${format}\``);
  const suite = flags.values.get('--suite');
  const execution = flags.values.get('--execution');
  oneRecord(suite, execution, '--execution');
  const limit = countOf(flags.values.get('--limit'), 'own tests to name for each region, states no call reached for each function, and files each `Not read:` line names under a folder') ?? DEEP_TESTS;
  const closes = claimOf(flags, root);
  const target = flags.values.get('--target');
  if (target !== undefined) {
    if (!GRADES.includes(target)) throw new OperatorError(`\`--target\` takes a grade, ${GRADES.join(', ')}, not \`${target}\`.`);
    if (scopes.length === 0 && enteredBy === undefined) throw new OperatorError('`--target` lists the scopes below a grade under a folder: ask with `--file <folder>`.');
  }
  return {
    command: 'grow',
    root,
    files: [...new Set(files)],
    scopes: [...new Set(scopes)],
    ...(enteredBy === undefined ? {} : { enteredBy }),
    ...(target === undefined ? {} : { target }),
    functions: [...new Set(functions)],
    ...(since === undefined ? {} : { since }),
    ...(suite === undefined ? {} : { suite }),
    ...(execution === undefined ? {} : { execution: resolve(execution) }),
    format,
    limit,
    ...(closes === undefined ? {} : { closes }),
  };
}

/** `--entered-by <file>[:<name>]`: a test file as the checkout spells it, and the case of it a name after the first `:` chooses. */
function enteredOf(flags: Flags, root: string, isFolder: (path: string) => boolean): ParsedGrow['enteredBy'] {
  const raw = flags.values.get('--entered-by');
  if (raw === undefined) return undefined;
  const named = caseOf(raw, root, '--entered-by');
  if (named === undefined) throw new OperatorError(`\`--entered-by\` takes \`<test file>\` or \`<test file>:<name>\`, not \`${raw}\`.`);
  if (isFolder(named.file)) throw new OperatorError(`\`${named.file}\` is a folder: \`--entered-by\` takes a test file, and \`--file ${named.file}\` lists the functions under a folder.`);
  return named;
}

/** `<file>[:<name>]`, split at the first `:`, the file as the checkout spells it; `undefined` when either side of the `:` is empty. */
function caseOf(raw: string, root: string, flag: string): { file: string; name?: string } | undefined {
  const at = raw.indexOf(':');
  if (raw === '' || at === 0 || at === raw.length - 1) return undefined;
  const file = checkoutFile(root, at < 0 ? raw : raw.slice(0, at), flag);
  return at < 0 ? { file } : { file, name: raw.slice(at + 1) };
}

/** `--closes`, `--test` and `--cites` as one claim: a case is named by its file and its name, a line by its file and its number. */
function claimOf(flags: Flags, root: string): GrowClaim | undefined {
  const id = flags.values.get('--closes');
  const test = flags.values.get('--test');
  const cites = flags.values.get('--cites');
  if (id === undefined) {
    if (test !== undefined || cites !== undefined) throw new OperatorError('`--test` and `--cites` name the test that closes a region: ask with `--closes <id>`, the id `grow` gave it.');
    return undefined;
  }
  if (!/^[0-9a-f]{10}$/u.test(id)) throw new OperatorError(`\`--closes\` takes the id \`grow\` gave an unguarded region, ten hex digits, not \`${id}\`.`);
  const named = test?.includes(':') === true ? caseOf(test, root, '--test') : undefined;
  if (named?.name === undefined) throw new OperatorError('`--closes` needs `--test <file>:<name>`: the test file and the name the record gives the case.');
  const line = cites?.slice(cites.lastIndexOf(':') + 1);
  if (cites !== undefined && (cites.lastIndexOf(':') <= 0 || !/^[1-9][0-9]*$/u.test(line!))) {
    throw new OperatorError(`\`--cites\` takes \`<file>:<line>\`, the assertion the test rests on, not \`${cites}\`.`);
  }
  return {
    id,
    test: { file: named.file, name: named.name },
    ...(cites === undefined ? {} : { cites: { file: checkoutFile(root, cites.slice(0, cites.lastIndexOf(':')), '--cites'), line: Number(line) } }),
  };
}
