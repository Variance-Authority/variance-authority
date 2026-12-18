// compass: variance-authority.reach.crossings
import { spanOf } from '@variance-authority/core/span';
import { OperatorError } from './exit.js';
import { noPositionals, type Flags } from './args.js';

const DAY = 86_400_000;
/** Two weeks: the window CI dashboards default to. */
export const VIEW_SINCE_DEFAULT = 14 * DAY;

export interface ParsedView {
  readonly command: 'view';
  /** `--suite`: the declared suite whose recording is read. Absent: the first that holds one. */
  readonly suite?: string;
  /** `--from`: the source file or directory the Map follows imports from. */
  readonly from?: string;
  /** `--since`: how far back the History tab reads kept mainline records and the Map counts commits, in ms. Absent: two weeks. */
  readonly since?: number;
  /** `--concurrent`: whether the Map also reads the other worktrees and the open pull requests, which asks the forge. */
  readonly concurrent?: boolean;
}

/** The HTML report basename for a view of the checkout or a path. */
export function viewFilename(from: string | undefined): string {
  return from === undefined ? 'variance-view.html' : 'variance-view-from.html';
}

/** Parse `view`: the suite it reads, the window of its History tab and of the Map's commits, and whether unmerged work is read. */
export function parseViewArgs(flags: Flags): ParsedView {
  noPositionals(flags.positionals, 'view');
  const suite = flags.values.get('--suite');
  const since = flags.values.get('--since');
  const from = flags.values.get('--from');
  return { command: 'view', ...(suite === undefined ? {} : { suite }), ...(from === undefined ? {} : { from }), ...(since === undefined ? {} : { since: windowOf(since) }), ...(flags.present.has('--concurrent') ? { concurrent: true } : {}) };
}

/** `14d` or `2w`: a window in days or weeks, as ms. A month has no fixed length, so `m` is refused. */
function windowOf(value: string): number {
  const span = spanOf(value);
  if (span === undefined || span.unit === 'm') throw new OperatorError(`view: --since takes days or weeks, such as 14d or 2w, not ${value}`);
  return span.count * (span.unit === 'w' ? 7 : 1) * DAY;
}
