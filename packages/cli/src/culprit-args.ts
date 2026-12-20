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
  /** The test command, as it follows `--`. */
  readonly run: readonly [string, ...string[]];
}

/** `culprit --run <id> [--records <pattern>] [--setup <command>] -- <command>...`. */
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
  return { command: 'culprit', id, records, setup: flags.values.get('--setup'), run: [program, ...args] };
}
