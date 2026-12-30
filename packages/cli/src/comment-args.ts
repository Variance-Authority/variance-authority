import { resolve } from 'node:path';
import type { Flags } from './args.js';
import { OperatorError } from './exit.js';

/**
 * `marker`: the line a poster finds its comment by. `cleared`: what a clean run
 * leaves in a docket's place. `did-not-run`: what a run that exited `2` leaves.
 */
const PRINTS = ['marker', 'cleared', 'did-not-run'] as const;
export type CommentPrint = (typeof PRINTS)[number];

export interface ParsedComment {
  readonly command: 'comment';
  readonly config: string;
  readonly bodyFile?: string;
  readonly runUrl?: string;
  /** `--to-accept`: how a reviewer accepts in this repository, in the operator's words. */
  readonly toAccept?: string;
  /** `--image-root`: the URL the report's image paths resolve against, where the operator published them. */
  readonly imageRoot?: string;
  /** The one text asked for in place of the docket, read from the config and no report. */
  readonly print?: CommentPrint;
  /** Reports to read instead of the configured one. More than one is merged. */
  readonly reports: readonly string[];
}

export function parseCommentArgs(flags: Flags, config: string): ParsedComment {
  const bodyFile = flags.values.get('--body-file');
  // An empty value is the workflow's "the operator set nothing", which must read
  // as absent rather than as a link to '' or an instruction that says nothing.
  const runUrl = flags.values.get('--run-url') || undefined;
  const toAccept = flags.values.get('--to-accept') || undefined;
  const imageRoot = flags.values.get('--image-root') || undefined;
  const reports = flags.positionals.map((path) => resolve(path));

  // Each names a different text, and answering two at once would mean deciding
  // which one the exit code is about.
  const print = PRINTS.find((flag) => flags.present.has(`--${flag}`));
  if (print !== undefined) {
    const beside = [
      ...PRINTS.filter((flag) => flag !== print && flags.present.has(`--${flag}`)).map((flag) => `--${flag}`),
      ...(bodyFile !== undefined ? ['--body-file'] : []),
      ...(runUrl !== undefined && print !== 'did-not-run' ? ['--run-url'] : []),
      ...(toAccept !== undefined ? ['--to-accept'] : []),
      ...(imageRoot !== undefined ? ['--image-root'] : []),
      ...(reports.length > 0 ? ['a report'] : []),
    ];
    if (beside.length > 0) {
      const alone = print === 'did-not-run' ? 'takes --run-url alone' : 'takes no other flag';
      throw new OperatorError(
        `\`--${print}\` prints its own text from the config and ${alone}; drop ${beside.join(', ')}`,
      );
    }
  }

  return {
    command: 'comment',
    config,
    ...(print !== undefined ? { print } : {}),
    ...(bodyFile !== undefined ? { bodyFile } : {}),
    ...(runUrl !== undefined ? { runUrl } : {}),
    ...(toAccept !== undefined ? { toAccept } : {}),
    ...(imageRoot !== undefined ? { imageRoot } : {}),
    reports,
  };
}
