// compass: variance-authority.reach
import { resolve } from 'node:path';
import { countOf, noPositionals, oneRecord, type Flags } from './args.js';
import { checkoutFile } from './checkout-file.js';
import { DEEP_TESTS } from './commands/evidence-gap.js';
import { OperatorError } from './exit.js';

/** `variance grow`: the area asked about, what in it the change touches, and the record it is read from. */
export interface ParsedGrow {
  readonly command: 'grow';
  /** The project root the run recorded against; defaults to the working directory. */
  readonly root: string;
  /** `--file`, repeated or comma separated, as the record spells each path. Empty under `--since` alone: the diff names the files. */
  readonly files: readonly string[];
  /** `--function`, repeated: the declarations the change touches. Empty when every region of the area is touched, or the diff says which. */
  readonly functions: readonly string[];
  /** `--since <ref>`: the regions the diff from there changed are the touched ones. */
  readonly since?: string;
  readonly suite?: string;
  readonly execution?: string;
  readonly format: 'text' | 'json';
  /** `--limit`: how many own tests each region to read names; {@link DEEP_TESTS} when not said, as covering's Deep gap names. */
  readonly limit: number;
}

/**
 * Parse `variance grow`. An area is needed, from `--file` or from the diff
 * `--since` reads; `--function` and `--since` both say what the change
 * touches, so they are alternatives.
 */
export function parseGrowArgs(flags: Flags): ParsedGrow {
  noPositionals(flags.positionals, 'grow');
  const root = resolve(flags.values.get('--root') ?? process.cwd());
  const files = (flags.repeated.get('--file') ?? []).flatMap((raw) => raw.split(',')).filter((file) => file !== '').map((file) => checkoutFile(root, file, '--file'));
  const functions = (flags.repeated.get('--function') ?? []).filter((name) => name !== '');
  const since = flags.values.get('--since');
  if (since === '') throw new OperatorError('`--since` takes a ref, such as `origin/main`.');
  if (files.length === 0 && since === undefined) {
    throw new OperatorError('grow needs `--file <path>` or `--since <ref>`: the files a change is in, or the diff that names them.');
  }
  if (since !== undefined && functions.length > 0) {
    throw new OperatorError('`--since` and `--function` are alternatives: each says what the change touches, the diff by its lines and `--function` by name.');
  }
  const format = flags.values.get('--format') ?? 'text';
  if (format !== 'text' && format !== 'json') throw new OperatorError(`--format must be text or json, not \`${format}\``);
  const suite = flags.values.get('--suite');
  const execution = flags.values.get('--execution');
  oneRecord(suite, execution, '--execution');
  const limit = countOf(flags.values.get('--limit'), 'own tests to name for each region') ?? DEEP_TESTS;
  return {
    command: 'grow',
    root,
    files: [...new Set(files)],
    functions: [...new Set(functions)],
    ...(since === undefined ? {} : { since }),
    ...(suite === undefined ? {} : { suite }),
    ...(execution === undefined ? {} : { execution: resolve(execution) }),
    format,
    limit,
  };
}
