// compass: variance-authority.report.agent-surface
import type { Flags } from './args.js';
import { OperatorError } from './exit.js';

export interface ParsedInit {
  readonly command: 'init';
  /** Take out what an install put in, rather than put it in. */
  readonly remove: boolean;
  /** Write the changes it prints. */
  readonly yes: boolean;
}

/** `init --agent [--remove] [--dry-run | --yes]`. */
export function parseInitArgs(flags: Flags): ParsedInit {
  const [stray] = flags.positionals;
  if (stray !== undefined) throw new OperatorError(`\`init\` takes no argument, and was given \`${stray}\``);
  if (!flags.present.has('--agent')) throw new OperatorError('`init` needs --agent: it sets up a coding agent');
  const yes = flags.present.has('--yes');
  if (yes && flags.present.has('--dry-run')) throw new OperatorError('`init` takes --dry-run, which writes nothing, or --yes, which writes, not both');
  return { command: 'init', remove: flags.present.has('--remove'), yes };
}
