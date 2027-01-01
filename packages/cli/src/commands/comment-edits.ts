import { type ReachReport, trailsFromEdits } from '@variance-authority/report';
import { DEFAULT_LIMITS, type CommentOptions } from './comment.js';
import { explainedOf, unreachedOf } from './comment-concern.js';
import { picturesOf } from './comment-images.js';
import { editsMarker } from './comment-marker.js';
import { cappedItems, code, count } from './comment-text.js';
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
  /** As the walk names it: from the directory the run was in, which need not be the top of the repository. */
  readonly path: string;
  readonly body: string;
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
export function editCommentsOf(options: Pick<CommentOptions, 'project' | 'report' | 'imageRoot'>): EditComments {
  const { project, report, imageRoot } = options;
  const marker = editsMarker(project);
  const { reach } = report;
  if (reach === undefined || reach.subjects === undefined) {
    return { marker, comments: [], gone: `${marker}\nA later run did not check which edited files reach what changed.`, most: FILES };
  }

  const pictures = picturesOf(report, imageRoot);
  const files = [...byFile(report, reach)]
    .flatMap(([path, causes]) => {
      const subjects = new Set(causes.flatMap(({ subjects: within }) => within));
      const picture = [...subjects].map(pictures).find((found) => found !== undefined);
      return picture === undefined ? [] : [{ path, causes, subjects, picture }];
    })
    .sort((a, b) => b.subjects.size - a.subjects.size);

  const comments = files.map(({ path, causes, picture }): EditComment => {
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
    return { path, body };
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

/** The docket's causes a chain leads to, under the edited file it starts at, most subjects first, then in the docket's order. */
function byFile(report: CliRunReport, reach: ReachReport): ReadonlyMap<string, readonly Reached[]> {
  const trails = trailsFromEdits(reach);
  const docket = docketOf(report);
  const answered = new Set([...explainedOf(docket), ...unreachedOf(report, docket, reach)]);

  const reached = docket.causes.flatMap(({ label, named, namedIn }): Reached[] => {
    const trail = named ? trails.get(label) : undefined;
    const subjects = namedIn.filter((subject) => !answered.has(subject));
    return trail === undefined || subjects.length === 0 ? [] : [{ label, trail, subjects }];
  });

  const files = new Map<string, Reached[]>();
  for (const entry of reached.sort((a, b) => b.subjects.length - a.subjects.length)) {
    const [path] = entry.trail as [string];
    files.set(path, [...(files.get(path) ?? []), entry]);
  }
  return files;
}
