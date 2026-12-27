// compass: variance-authority.report.agent-surface
import type { Flags } from './args.js';
import { OperatorError } from './exit.js';

export interface ParsedInit {
  readonly command: 'init';
  /** Take out what an install put in, rather than put it in. */
  readonly remove: boolean;
  /** `ask` a person, take `--yes` as the answer, or `print` and stop. */
  readonly approval: 'ask' | 'given' | 'print';
}

/** `init --agent [--remove] [--dry-run | --yes]`. */
export function parseInitArgs(flags: Flags): ParsedInit {
  const [stray] = flags.positionals;
  if (stray !== undefined) throw new OperatorError(`\`init\` takes no argument, and was given \`${stray}\``);
  if (!flags.present.has('--agent')) throw new OperatorError('`init` needs --agent: it sets up a coding agent, and nothing else yet');
  const [print, given] = [flags.present.has('--dry-run'), flags.present.has('--yes')];
  if (print && given) throw new OperatorError('`init` takes --dry-run, which writes nothing, or --yes, which writes without asking, not both');
  return { command: 'init', remove: flags.present.has('--remove'), approval: print ? 'print' : given ? 'given' : 'ask' };
}
