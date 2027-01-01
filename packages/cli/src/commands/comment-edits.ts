import { posix } from 'node:path';
import { type ReachReport, reachedByEdit } from '@variance-authority/report';
import { DEFAULT_LIMITS, type CommentOptions } from './comment.js';
import { explainedOf, unreachedOf } from './comment-concern.js';
import { picturesOf, takePicture } from './comment-images.js';
import { editsMarker } from './comment-marker.js';
import { cappedItems, code, count } from './comment-text.js';
import { blocksOf, type ChangedBlock } from './diff-blocks.js';
import { type CauseEntry, docketOf } from './docket.js';
import type { CliRunReport } from './run-report.js';

/**
 * Comments a project may have on one pull request's files. Each one is a
 * conversation in the review. The poster holds to it, since only the pull
 * request says which files have one.
 */
const FILES = 3;

/** One review comment: the edited file it belongs on, and what it says there. */
export interface EditComment {
  /** From the top of the repository, as the pull request names it. */
  readonly path: string;
  readonly body: string;
  /** The lines the comment goes on, as that side of the pull request's diff numbers them. Without it, the comment is on the file. */
  readonly on?: { readonly side: 'old' | 'new'; readonly start: number; readonly end: number };
}

/** What a poster needs to bring a pull request's review comments up to this run. */
export interface EditComments {
  /** The first line of every body here. With the file a comment is on, it finds that comment on the next run. */
  readonly marker: string;
  /** One per file, the most changed subjects first. They can be more than `most`. */
  readonly comments: readonly EditComment[];
  /** The body for an earlier comment of this project whose file `comments` does not hold. */
  readonly gone: string;
  /** How many this project may have on the pull request, with those of earlier runs. */
  readonly most: number;
}

/** A cause of the docket that a chain leads to. */
interface Reached extends Pick<CauseEntry, 'label' | 'subjects'> {
  readonly trail: readonly string[];
}

/**
 * The changes an edited file reaches, as comments for that file.
 *
 * Only what the walk in `report.reach` leads to: a component the run named, not
 * the largest region, and a chain that starts at a file of the diff. The chain
 * is the shortest one, so the file is the nearest edit. Another edit can reach
 * the component too, which is why the text never calls this one the cause.
 *
 * A file with no picture to show is left out: beside the edit is where the
 * picture is worth a conversation, and the docket says the rest.
 */
export function editCommentsOf(
  options: Pick<CommentOptions, 'project' | 'report' | 'imageRoot'> & {
    /** The pull request's own diff. */
    readonly diff: string;
  },
): EditComments {
  const { project, report, imageRoot } = options;
  const marker = editsMarker(project);
  const { reach } = report;
  const directory = reach?.directory;
  // Without the directory, no path of the walk can be told in the pull request's terms.
  if (reach?.subjects === undefined || directory === undefined) {
    return { marker, comments: [], gone: `${marker}\nA later run did not check which edited files reach what changed.`, most: FILES };
  }

  const blocks = blocksOf(options.diff);
  const pictures = picturesOf(report, imageRoot);
  const files = byFile(report, reach)
    .flatMap(([path, causes]) => {
      const subjects = new Set(causes.flatMap(({ subjects: within }) => within));
      const picture = takePicture([...subjects], new Set(), pictures)?.picture;
      return picture === undefined ? [] : [{ path, causes, subjects, picture }];
    })
    .sort((a, b) => b.subjects.size - a.subjects.size);

  const comments = files.map(({ path: walked, causes, picture }): EditComment => {
    const path = posix.join(directory, walked);
    const body = [
      `${marker}\nThis edit reaches ${causes.length === 1 ? 'a component' : 'components'} that changed in ${code(project)}.`,
      picture,
      cappedItems(
        causes,
        DEFAULT_LIMITS.causes,
        ({ label, trail, subjects: within }) =>
          `- ${code(label)} changed in ${count(within.length, 'subject')}: ${trail.map(code).join(' → ')}`,
      ).join('\n'),
    ].join('\n\n');
    return { path, body, ...placeOf(blocks.get(path)) };
  });

  return {
    marker,
    comments,
    gone:
      `${marker}\nNo longer seen here: in a later run, what this edit reaches did not differ, had no picture, ` +
      "or was not compared. The pull request's conversation holds the whole list.",
    most: FILES,
  };
}

/**
 * On the changed block when the file has one, and on the file when it has more
 * or the diff shows none, since the walk knows the file and not the line.
 */
function placeOf(blocks: readonly ChangedBlock[] = []): Pick<EditComment, 'on'> {
  const [block, another] = blocks;
  if (block === undefined || another !== undefined) return {};
  if (block.written !== undefined) return { on: { side: 'new', ...block.written } };
  return block.removed === undefined ? {} : { on: { side: 'old', ...block.removed } };
}

/** Under each edited file, the docket's causes a chain from it leads to, most subjects first, then in the docket's order. */
function byFile(report: CliRunReport, reach: ReachReport): readonly (readonly [path: string, causes: readonly Reached[]])[] {
  const docket = docketOf(report);
  const answered = new Set([...explainedOf(docket), ...unreachedOf(report, docket, reach)]);
  const causes = docket.causes
    .filter(({ named }) => named)
    .map(({ label, namedIn }) => ({ label, subjects: namedIn.filter((subject) => !answered.has(subject)) }))
    .filter(({ subjects }) => subjects.length > 0)
    .sort((a, b) => b.subjects.length - a.subjects.length);

  return [...reachedByEdit(reach)].map(([path, components]) => {
    const trails = new Map(components.map(({ component, trail }) => [component, trail]));
    return [path, causes.flatMap((cause): Reached[] => {
      const trail = trails.get(cause.label);
      return trail === undefined ? [] : [{ ...cause, trail }];
    })];
  });
}
