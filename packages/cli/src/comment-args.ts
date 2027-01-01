import { resolve } from 'node:path';
import type { Flags } from './args.js';
import { OperatorError } from './exit.js';

/**
 * `marker`: the line a poster finds its comment by. `cleared`: what a clean run
 * leaves in a docket's place. `did-not-run`: what a run that did not happen leaves.
 */
const PRINTS = ['marker', 'cleared', 'did-not-run'] as const;
type CommentPrint = (typeof PRINTS)[number];

export interface ParsedComment {
  readonly command: 'comment';
  readonly config: string;
  readonly bodyFile?: string;
  readonly runUrl?: string;
  /** `--to-accept`: how a reviewer accepts in this repository, in the operator's words. */
  readonly toAccept?: string;
  /** `--lost-baselines`: why a store that should hold baselines has none and how to record them again, in the operator's words. */
  readonly lostBaselines?: string;
  /** `--image-root`: the URL the report's image paths resolve against, where the operator published them. */
  readonly imageRoot?: string;
  /** `--edits-file`: where the comments for the edited files are written, as JSON. */
  readonly editsFile?: string;
  /** `--diff`: the pull request's own diff, which says the lines those comments go on. There with `editsFile`, and only then. */
  readonly diff?: string;
  /** The one text asked for in place of the docket, read from the config and no report. */
  readonly print?: CommentPrint;
  /** `--by`: who accepted what the docket asked about, named where `--cleared` replaces it. */
  readonly by?: string;
  /** Reports to read instead of the configured one. More than one is merged. */
  readonly reports: readonly string[];
}

export function parseCommentArgs(flags: Flags, config: string): ParsedComment {
  const bodyFile = flags.values.get('--body-file');
  // An empty value is the workflow's "the operator set nothing", which must read
  // as absent rather than as a link to '' or an instruction that says nothing.
  const runUrl = flags.values.get('--run-url') || undefined;
  const toAccept = flags.values.get('--to-accept') || undefined;
  const lostBaselines = flags.values.get('--lost-baselines') || undefined;
  const imageRoot = flags.values.get('--image-root') || undefined;
  const editsFile = flags.values.get('--edits-file') || undefined;
  const diff = flags.values.get('--diff') || undefined;
  const by = flags.values.get('--by') || undefined;
  const reports = flags.positionals.map((path) => resolve(path));

  // Each names a different text, and answering two at once would mean deciding
  // which one the exit code is about.
  const print = PRINTS.find((flag) => flags.present.has(`--${flag}`));
  if (print !== undefined) {
    const beside = [
      ...PRINTS.filter((flag) => flag !== print && flags.present.has(`--${flag}`)).map((flag) => `--${flag}`),
      ...(bodyFile !== undefined ? ['--body-file'] : []),
      ...(runUrl !== undefined && print !== 'did-not-run' ? ['--run-url'] : []),
      ...(by !== undefined && print !== 'cleared' ? ['--by'] : []),
      ...(toAccept !== undefined ? ['--to-accept'] : []),
      ...(lostBaselines !== undefined ? ['--lost-baselines'] : []),
      ...(imageRoot !== undefined ? ['--image-root'] : []),
      ...(editsFile !== undefined ? ['--edits-file'] : []),
      ...(diff !== undefined ? ['--diff'] : []),
      ...(reports.length > 0 ? ['a report'] : []),
    ];
    if (beside.length > 0) {
      const alone = { marker: 'takes no other flag', cleared: 'takes --by alone', 'did-not-run': 'takes --run-url alone' }[print];
      throw new OperatorError(
        `\`--${print}\` prints its own text from the config and ${alone}; drop ${beside.join(', ')}`,
      );
    }
  } else if (by !== undefined) {
    throw new OperatorError('`--by` names who accepted in the text `--cleared` prints; add --cleared or drop --by');
  } else if (diff !== undefined && editsFile === undefined) {
    throw new OperatorError('`--diff` says which lines the comments of `--edits-file` go on; add --edits-file or drop --diff');
  } else if (editsFile !== undefined && diff === undefined) {
    throw new OperatorError('`--edits-file` needs the pull request\'s diff to place its comments; add --diff or drop --edits-file');
  }

  return {
    command: 'comment',
    config,
    ...(print !== undefined ? { print } : {}),
    ...(by !== undefined ? { by } : {}),
    ...(bodyFile !== undefined ? { bodyFile } : {}),
    ...(runUrl !== undefined ? { runUrl } : {}),
    ...(toAccept !== undefined ? { toAccept } : {}),
    ...(lostBaselines !== undefined ? { lostBaselines } : {}),
    ...(imageRoot !== undefined ? { imageRoot } : {}),
    ...(editsFile !== undefined ? { editsFile } : {}),
    ...(diff !== undefined ? { diff } : {}),
    reports,
  };
}
