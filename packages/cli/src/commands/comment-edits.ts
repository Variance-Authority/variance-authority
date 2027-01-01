import { type ReachReport, movedUnreached } from '@variance-authority/report';
import { DEFAULT_LIMITS, type CommentOptions } from './comment.js';
import { explainedOf } from './comment-concern.js';
import { picturesOf } from './comment-images.js';
import { editsMarker } from './comment-marker.js';
import { cappedItems, clampComment, code, count } from './comment-text.js';
import { type CauseEntry, docketOf } from './docket.js';
import type { CliRunReport } from './run-report.js';

/** Edited files that get a comment of their own. Each one is a conversation in the review. */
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
  readonly comments: readonly EditComment[];
  /** The body for an earlier comment of this project whose file `comments` does not hold. */
  readonly gone: string;
}

/** A cause of the docket that a chain leads to. */
interface Reached extends Pick<CauseEntry, 'label' | 'subjects' | 'pixels'> {
  readonly trail: readonly string[];
}

/**
 * The changes an edited file reaches, as comments for that file.
 *
 * Only what the walk in `report.reach` leads to: a component the run named, not
 * the largest region, and a chain that starts at a file of the diff. The chain
 * is the shortest one, so the file is the nearest edit. Another edit can reach
 * the component too, which is why the text never calls this one the cause.
 */
export function editCommentsOf(options: Pick<CommentOptions, 'project' | 'report' | 'imageRoot'>): EditComments {
  const { project, report, imageRoot } = options;
  const marker = editsMarker(project);
  const { reach } = report;
  if (reach === undefined || reach.subjects === undefined) {
    return { marker, comments: [], gone: `${marker}\nA later run did not check which edited files reach what changed.` };
  }

  const pictures = picturesOf(report, imageRoot);
  const files = [...byFile(report, reach)]
    .map(([path, causes]) => ({ path, causes, subjects: new Set(causes.flatMap(({ subjects }) => subjects)) }))
    .sort((a, b) => b.subjects.size - a.subjects.size || pixelsOf(b.causes) - pixelsOf(a.causes));

  const comments = files.slice(0, FILES).map(({ path, causes, subjects }): EditComment => {
    const picture = [...subjects].map(pictures).find((found) => found !== undefined);
    const body = [
      `${marker}\nThis edit reaches ${causes.length === 1 ? 'a component' : 'components'} that changed in ${code(project)}.`,
      ...(picture === undefined ? [] : [picture]),
      cappedItems(
        causes,
        DEFAULT_LIMITS.causes,
        ({ label, trail, subjects: within }) =>
          `- ${code(label)} changed in ${count(within.length, 'subject')}: ${trail.map(code).join(' → ')}`,
      ).join('\n'),
    ].join('\n\n');
    return { path, body: clampComment(body, DEFAULT_LIMITS.characters, () => '\n\nThe run report holds the rest.') };
  });

  return {
    marker,
    comments,
    gone:
      `${marker}\nNo longer seen here: in a later run, what this edit reaches did not differ, was not among the ` +
      "largest changes, or was not compared. The pull request's conversation holds the whole list.",
  };
}

/** The docket's causes a chain leads to, under the edited file it starts at, most subjects first. */
function byFile(report: CliRunReport, reach: ReachReport): ReadonlyMap<string, readonly Reached[]> {
  const edited = new Set(reach.changed);
  const trails = new Map(reach.components.map(({ component, trail }) => [component, trail]));
  const docket = docketOf(report);
  const explained = explainedOf(docket);
  // `CauseEntry.namedIn` counts the subjects with a cause region. The others are under the entry by area alone.
  const traced = new Set(
    report.observations
      .filter((entry) => entry.regions.some(({ cause }) => cause) && !explained.has(entry.subject) && !movedUnreached(entry, reach))
      .map(({ subject }) => subject),
  );

  const reached = docket.causes.flatMap(({ label, named, subjects, pixels }): Reached[] => {
    const trail = named ? trails.get(label) : undefined;
    const within = subjects.filter((subject) => traced.has(subject));
    return trail === undefined || !edited.has(trail[0]!) || within.length === 0 ? [] : [{ label, trail, subjects: within, pixels }];
  });

  const files = new Map<string, Reached[]>();
  for (const entry of reached.sort((a, b) => b.subjects.length - a.subjects.length || b.pixels - a.pixels)) {
    const [path] = entry.trail as [string];
    files.set(path, [...(files.get(path) ?? []), entry]);
  }
  return files;
}

const pixelsOf = (causes: readonly Reached[]): number => causes.reduce((sum, { pixels }) => sum + pixels, 0);
