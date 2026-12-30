// compass: variance-authority.reach
import { spanWindow } from '@variance-authority/core/span';
import { noPositionals, type Flags } from './args.js';
import { OperatorError } from './exit.js';

/** Two weeks: enough pull requests to judge by, and within the 90 days GitHub keeps an artifact by default. */
const WINDOW = '14d';

export type ParsedTrial =
  /** Before the tests: keeps what selection would run. */
  | { readonly command: 'trial'; readonly verb: 'select'; readonly suite?: string | undefined; readonly row: string }
  /** After the tests: keeps what they did beside it. */
  | { readonly command: 'trial'; readonly verb: 'keep'; readonly row: string }
  /** Reads the rows the pull requests of the last `since` ms uploaded. */
  | { readonly command: 'trial'; readonly verb: 'report'; readonly suite?: string | undefined; readonly since: number; readonly window: string };

/** `trial select [--suite <name>] --row <file>`, `trial keep --row <file>` and `trial report [--suite <name>] [--since 14d]`. */
export function parseTrialArgs(flags: Flags): ParsedTrial {
  const [verb, ...rest] = flags.positionals;
  const suite = flags.values.get('--suite');
  const said = flags.values.get('--since');
  const row = flags.values.get('--row');
  if (verb !== 'select' && verb !== 'keep' && verb !== 'report') throw new OperatorError(`\`trial\` needs select, keep or report${verb === undefined ? '' : `, not \`${verb}\``}`);
  noPositionals(rest, `trial ${verb}`);
  if (verb === 'report') {
    if (row !== undefined) throw new OperatorError('`trial report` takes no --row: it downloads the rows the runs uploaded');
    const window = said ?? WINDOW;
    const since = spanWindow(window, ['d', 'w']);
    if (since === undefined) throw new OperatorError(`trial report: --since takes days or weeks, such as 14d or 2w, not ${window}`);
    return { command: 'trial', verb, suite, since, window };
  }
  if (said !== undefined) throw new OperatorError(`\`trial ${verb}\` takes no --since: only \`trial report\` reads a window`);
  if (row === undefined) throw new OperatorError(`\`trial ${verb}\` needs --row: the file that holds this run of the trial`);
  if (verb === 'select') return { command: 'trial', verb, suite, row };
  if (suite !== undefined) throw new OperatorError('`trial keep` takes no --suite: the row names it');
  return { command: 'trial', verb, row };
}
