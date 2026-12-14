// compass: variance-authority.reach
import type { Flags } from './args.js';
import { OperatorError } from './exit.js';

export interface ParsedProves {
  readonly command: 'proves';
  /** The test file that declares the asked test. */
  readonly file: string;
  /** One test of the file, by its name or a word of it; every recorded test of the file when absent. */
  readonly name?: string;
  /** The command that runs the asked tests, as it follows `--`. */
  readonly run: readonly [string, ...string[]];
  /** One source file whose regions are broken; every file the asked tests entered when absent. */
  readonly source?: string;
  /** One function, or a scope that holds functions, whose regions are broken, as `covering --function` names it; every region the asked tests entered when absent. */
  readonly function?: string;
}

/** `proves --file <path> [--name <name>] [--source <path>] [--function <name>] -- <command>...`. */
export function parseProvesArgs(flags: Flags): ParsedProves {
  const file = flags.values.get('--file');
  if (file === undefined) throw new OperatorError('`proves` needs --file: the test file that declares the test');
  const name = flags.values.get('--name');
  const source = flags.values.get('--source');
  const named = flags.values.get('--function');
  const [program, ...args] = flags.positionals;
  if (program === undefined) throw new OperatorError('`proves` needs a command that runs the test, after `--`');
  return { command: 'proves', file, ...(name === undefined ? {} : { name }), ...(source === undefined ? {} : { source }), ...(named === undefined ? {} : { function: named }), run: [program, ...args] };
}
