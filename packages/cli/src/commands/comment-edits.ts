import { type ReachReport, movedUnreached } from '@variance-authority/report';
import { DEFAULT_LIMITS, type CommentOptions } from './comment.js';
import { explainedOf } from './comment-concern.js';
import { picturesOf } from './comment-images.js';
import { cappedItems, clampComment, code, count } from './comment-text.js';
import { docketOf } from './docket.js';
import { projectSegment } from '../project-segment.js';
import type { CliRunReport } from './run-report.js';

/** Edited files that get a comment of their own. Each one is a conversation in the review. */
const FILES = 3;

/** One review comment: the edited file it belongs on, and what it says there. */
export interface EditComment {
  /** Repository-relative, as the walk names it. */
  readonly path: string;
  /** The first line of `body`, which the poster finds this comment by on the next run. */
  readonly marker: string;
  readonly body: string;
}

/** What a poster needs to bring a pull request's review comments up to this run. */
export interface EditComments {
  /** What every marker of this project starts with, and no other project's does. */
  readonly family: string;
  readonly comments: readonly EditComment[];
  /** What replaces the text of an earlier comment of this project that `comments` does not hold. */
  readonly gone: string;
}

interface Reached {
  readonly component: string;
  readonly trail: readonly string[];
  readonly subjects: Set<string>;
  pixels: number;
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
  const family = `<!-- variance-authority: pr-edit v1 project=${projectSegment(project)} file=`;
  const { reach } = report;
  if (reach === undefined || reach.subjects === undefined) {
    return { family, comments: [], gone: 'A later run did not check which edited files reach what changed.' };
  }

  const pictures = picturesOf(report, imageRoot);
  const files = [...byFile(report, reach)]
    .map(([path, components]) => ({ path, components, subjects: new Set(components.flatMap((entry) => [...entry.subjects])) }))
    .sort((a, b) => b.subjects.size - a.subjects.size || pixelsOf(b.components) - pixelsOf(a.components));

  const comments = files.slice(0, FILES).map(({ path, components, subjects }): EditComment => {
    const marker = `${family}${projectSegment(path)} -->`;
    const picture = [...subjects].map(pictures).find((found) => found !== undefined);
    const body = [
      `${marker}\nThis edit reaches ${components.length === 1 ? 'a component' : 'components'} that changed in ${code(project)}.`,
      ...(picture === undefined ? [] : [picture]),
      cappedItems(
        components,
        DEFAULT_LIMITS.causes,
        ({ component, trail, subjects: within }) =>
          `- ${code(component)} changed in ${count(within.size, 'subject')}: ${trail.map(code).join(' → ')}`,
      ).join('\n'),
    ].join('\n\n');
    return { path, marker, body: clampComment(body, DEFAULT_LIMITS.characters, () => '\n\nThe run report holds the rest.') };
  });

  return {
    family,
    comments,
    gone: "No longer seen here: in a later run the largest changes lead to other edits, or to none. The pull request's conversation holds the whole list.",
  };
}

/** The changed components a chain leads to, under the edited file it starts at, most subjects first. */
function byFile(report: CliRunReport, reach: ReachReport): ReadonlyMap<string, readonly Reached[]> {
  const edited = new Set(reach.changed);
  const reached = new Map<string, Reached>();
  for (const { component, trail } of reach.components) {
    if (edited.has(trail[0]!)) reached.set(component, { component, trail, subjects: new Set(), pixels: 0 });
  }

  const explained = explainedOf(docketOf(report));
  for (const observation of report.observations) {
    const { subject, verdict, regions } = observation;
    if (verdict !== 'changed' || explained.has(subject) || movedUnreached(observation, reach)) continue;
    for (const { cause, component, pixels } of regions) {
      const entry = cause && component !== undefined ? reached.get(component) : undefined;
      if (entry === undefined) continue;
      entry.subjects.add(subject);
      entry.pixels += pixels;
    }
  }

  const files = new Map<string, Reached[]>();
  for (const entry of [...reached.values()].sort((a, b) => b.subjects.size - a.subjects.size || b.pixels - a.pixels)) {
    if (entry.subjects.size === 0) continue;
    const [path] = entry.trail as [string];
    files.set(path, [...(files.get(path) ?? []), entry]);
  }
  return files;
}

const pixelsOf = (components: readonly Reached[]): number => components.reduce((sum, { pixels }) => sum + pixels, 0);
