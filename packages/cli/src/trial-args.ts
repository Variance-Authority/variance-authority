// compass: variance-authority.reach
import { noPositionals, type Flags } from './args.js';
import { OperatorError } from './exit.js';
import { windowOf } from './view-args.js';

/** Two weeks: enough pull requests to judge by, and within the 90 days GitHub keeps an artifact by default. */
const WINDOW = '14d';

export interface ParsedTrialRun {
  readonly command: 'trial';
  readonly verb: 'run';
  readonly suite?: string | undefined;
  /** The test command, as it follows `--`. */
  readonly run: readonly string[];
}

export type ParsedTrial =
  /** Runs every test and keeps what selection would have run beside what they did. */
  | ParsedTrialRun
  /** Reads the rows the pull requests of the last `since` ms uploaded. */
  | { readonly command: 'trial'; readonly verb: 'report'; readonly suite?: string | undefined; readonly since: number; readonly window: string };

/** `trial run [--suite <name>] -- <command>...` and `trial report [--suite <name>] [--since 14d]`. */
export function parseTrialArgs(flags: Flags): ParsedTrial {
  const [verb, ...rest] = flags.positionals;
  const suite = flags.values.get('--suite');
  const said = flags.values.get('--since');
  if (verb === 'run') {
    if (said !== undefined) throw new OperatorError('`trial run` takes no --since: only `trial report` reads a window');
    if (rest.length === 0) throw new OperatorError('`trial run` needs a command to run, after `--`');
    return { command: 'trial', verb, suite, run: rest };
  }
  if (verb !== 'report') throw new OperatorError(`\`trial\` needs run or report${verb === undefined ? '' : `, not \`${verb}\``}`);
  noPositionals(rest, 'trial report');
  const window = said ?? WINDOW;
  return { command: 'trial', verb, suite, since: windowOf(window, 'trial report'), window };
}
