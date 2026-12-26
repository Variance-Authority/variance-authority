// compass: variance-authority.reach
import type { Flags } from './args.js';
import { OperatorError } from './exit.js';

/** What a command writes where the failing test files go. */
export const FILES = '{files}';

export interface ParsedCulprit {
  readonly command: 'culprit';
  /** The red run: its id, or the URL of it or of one of its jobs. */
  readonly id: string;
  /** The artifacts that hold the red run's records, as `gh run download --pattern` reads them; absent for a command that names its own tests. */
  readonly records?: string | undefined;
  /** A shell command that makes a fresh tree ready to test. */
  readonly setup?: string | undefined;
  /** `json` for a program that acts on the answer. */
  readonly format: 'text' | 'json';
  /** The test command, as it follows `--`. */
  readonly run: readonly [string, ...string[]];
}

/** `culprit --run <id> [--records <pattern>] [--setup <command>] [--format text|json] -- <command>...`. */
export function parseCulpritArgs(flags: Flags): ParsedCulprit {
  const id = flags.values.get('--run');
  if (id === undefined) throw new OperatorError('`culprit` needs --run: the id or the URL of the run that failed');
  const [program, ...args] = flags.positionals;
  if (program === undefined) throw new OperatorError('`culprit` needs a command that runs the tests, after `--`');
  const records = flags.values.get('--records');
  if (args.includes(FILES) !== (records !== undefined)) {
    throw new OperatorError(records === undefined
      ? `\`culprit\` needs --records for \`${FILES}\`: the artifacts of the run that hold its records, such as \`variance-shard-*\``
      : `\`culprit --records\` finds the failing files, and the command has no \`${FILES}\` argument to take them`);
  }
  const format = flags.values.get('--format') ?? 'text';
  if (format !== 'text' && format !== 'json') throw new OperatorError(`--format must be text or json, not \`${format}\``);
  return { command: 'culprit', id, records, setup: flags.values.get('--setup'), format, run: [program, ...args] };
}
