import { projectSegment } from '../project-segment.js';
import { docketTitle } from './comment-lead.js';
import { code } from './comment-text.js';

/**
 * The HTML comment the poster finds this project's comment by: invisible once
 * rendered, and keyed by `project`, so two gates on one pull request each find
 * their own. `projectSegment` spells the project, as carry does, so none closes
 * the comment early, and the space before `-->` keeps one marker from prefixing
 * another. Versioned: an incompatible format starts a new comment. `v1` carried
 * no project, and the poster takes a `v1` comment over when told to.
 */
export function commentMarker(project: string): string {
  return `<!-- variance-authority: pr-docket v2 project=${projectSegment(project)} -->`;
}

/** {@link commentMarker} for the comments on the edited files. They share one, and the file each is on tells them apart. */
export function editsMarker(project: string): string {
  return `<!-- variance-authority: pr-edit v1 project=${projectSegment(project)} -->`;
}

/**
 * What replaces a docket once a later run finds nothing to review.
 *
 * Replaced rather than deleted: one comment per marker stays, and deleting it
 * would leave the check's history with a gap nobody can account for. Printed
 * apart from the render, which stays empty on a clean run, because that empty
 * body is how a poster knows to write nothing on a pull request it never touched.
 * `by` is who accepted what the docket asked about, when the poster was told: the
 * docket held that name, and this text is what overwrites it.
 */
export function clearedComment(project: string, by?: string): string {
  return [
    commentMarker(project),
    '',
    `${docketTitle(project)} — nothing to review`,
    '',
    `${by === undefined ? '' : `Accepted by ${code(by)}. `}A later run found nothing to review.`,
  ].join('\n');
}

/**
 * What the comment says of a run that did not happen: an exit `2`, a crash, or
 * a step of the poster's own that failed before the run.
 *
 * Read from the config alone, like the cleared comment, because such a run
 * wrote no report. The reason is not here for the same cause: the job's log is
 * the only place that holds it, so the log is what this links.
 */
export function didNotRunComment(project: string, runUrl?: string): string {
  const job = runUrl === undefined ? "The job's log" : `[The job](${runUrl})'s log`;
  return [
    commentMarker(project),
    '',
    `${docketTitle(project)} — the run did not happen`,
    '',
    `No verdict was reached, so there is nothing to review or accept yet. ${job} says why. ` +
      'The next run replaces this comment.',
  ].join('\n');
}
