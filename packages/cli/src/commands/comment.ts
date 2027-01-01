import { EXIT_CLEAN, exitFor } from '../exit.js';
import type { CliRunReport } from './run-report.js';
import { docketOf } from './docket.js';
import {
  bulkBlocks,
  causeBlocks,
  coverageBlocks,
  driftBlocks,
  erroredBlocks,
  foldBlocks,
  metaBlocks,
  moveBlocks,
  skippedBlocks,
  warningBlocks,
  withoutCauseBlocks,
} from './comment-blocks.js';
import { concernBlocks, concernOf } from './comment-concern.js';
import { picturesOf } from './comment-images.js';
import { leadBlocks, openCauses } from './comment-lead.js';
import { commentMarker } from './comment-marker.js';
import { unstableBlocks } from './comment-unstable.js';
import { clampComment, COMMENT_CHARACTERS } from './comment-text.js';

/**
 * The run report as a pull-request comment: causes first, collateral counted.
 *
 * Why it leads with what it does, when it exists and why its marker sits in the
 * body is in `.compass/variance-authority/report/proposal-comment`. It has to
 * stay pure, report in and string out, because the action renders it in a Node
 * process that loads no browser driver. This file decides whether a comment
 * exists and in what order its blocks stand; the `comment-*.ts` siblings write them.
 */

/**
 * Where each list stops, and therefore where the comment starts saying so.
 *
 * `characters` is GitHub's own limit on an issue-comment body. Exceeding it does
 * not truncate the comment, it rejects the request — so the choice is between
 * cutting the body here with a statement of what was cut, and delivering nothing
 * at all. The others are judgement. `open` is small because each open cause may
 * cost a picture of height, and the report link stands under the last of them;
 * for the rest: past roughly twenty docket entries a
 * reviewer is scrolling, and a docket nobody reaches the end of is the unreadable
 * output this format exists to replace.
 */
export interface CommentLimits {
  /** Causes shown, each with its picture, before anything is expanded. */
  readonly open: number;
  /** Docket entries listed before the rest are counted. */
  readonly causes: number;
  /** Subject ids named inside one entry before the rest are counted. */
  readonly subjects: number;
  /** Unobserved subjects listed before the rest are counted. */
  readonly notObserved: number;
  /** Drifted tokens listed before the rest are counted. */
  readonly drift: number;
  /** Hard ceiling on the body, including the marker and the notice. */
  readonly characters: number;
}

export const DEFAULT_LIMITS: CommentLimits = {
  open: 3,
  causes: 20,
  subjects: 3,
  notObserved: 20,
  drift: 10,
  characters: COMMENT_CHARACTERS,
};

export interface CommentOptions {
  /** The config's `project`, whose {@link commentMarker} the body carries. */
  readonly project: string;
  readonly report: CliRunReport;
  /**
   * Where the full report and the images went.
   *
   * Printed when supplied, and the reason it matters is the counting: this
   * comment deliberately does not list collateral, so the reader needs somewhere
   * to go when the counted thing turns out to be the interesting one. Optional
   * because nothing here uploads anything — whether an artifact exists at all is
   * the operator's decision, made in their workflow, and inventing a link to a
   * place nobody published to would be worse than omitting it. Absent, the
   * comment also prints no command that reads this run's files.
   */
  readonly runUrl?: string;
  /**
   * How a reviewer accepts what the comment lists, in the operator's words.
   *
   * The comment is where the reviewer is when they decide, and accepting is the
   * one step it cannot take for them. Where that step lives — a workflow to
   * dispatch, a label, a command on a checkout — is this repository's policy, so
   * the operator states it and nothing here guesses.
   */
  readonly toAccept?: string;
  /**
   * Why this run found no baselines where the repository had recorded some, and
   * how to record them again, in the operator's words.
   *
   * Printed on the first screen whenever it is given, even over a run that
   * observed nothing. The report cannot say it: a lost store and a first run
   * leave the same report, and only the caller knows which one this is.
   */
  readonly lostBaselines?: string;
  /**
   * The URL the report's image paths resolve against, when the operator
   * published the images somewhere a comment can show them.
   *
   * Absent, the comment carries no picture, because a comment cannot hold an
   * image of its own and a link to a file nobody published is broken. Where
   * they go — a branch, a bucket, a CDN — is the operator's, like the report link.
   */
  readonly imageRoot?: string;
  readonly limits?: Partial<CommentLimits>;
}

/**
 * The comment body, or the empty string when there is nothing to review,
 * nothing NEW and no lost baselines to report.
 *
 * Empty rather than a cheerful "no visual changes". A bot that comments on every
 * green pull request trains the team to filter it out, and the filter does not
 * distinguish the green ones from the red ones.
 */
export function renderComment(options: CommentOptions): string {
  const { report } = options;

  // The comment's existence and the check's colour are one question, asked once.
  const docket = docketOf(report);
  if (exitFor(report) === EXIT_CLEAN && docket.fresh === 0 && options.lostBaselines === undefined) return '';

  const limits: CommentLimits = { ...DEFAULT_LIMITS, ...options.limits };
  const pictures = picturesOf(report, options.imageRoot);
  const open = openCauses(docket, limits);
  const openSubjects = new Set(open.flatMap(({ subject }) => subject ?? []));
  const concern = concernOf(report, docket, limits, pictures, openSubjects);
  const shownAbove = new Set([...openSubjects, ...concern.pictured]);

  const blocks = [
    commentMarker(options.project),
    ...leadBlocks(docket, options, open, pictures),
    ...concernBlocks(concern, limits, pictures),
    ...erroredBlocks(docket, limits),
    ...unstableBlocks(docket, limits),
    ...moveBlocks(docket, limits),
    ...warningBlocks(report, docket),
    ...driftBlocks(report, limits),
    ...coverageBlocks(report, docket, limits),
    ...foldBlocks([
      ...causeBlocks(docket, limits, pictures, open.length, shownAbove),
      ...bulkBlocks(report, limits, options.runUrl !== undefined),
      ...withoutCauseBlocks(docket, limits),
      ...skippedBlocks(docket),
      ...metaBlocks(report),
    ]),
  ];

  return clamp(blocks.join('\n\n'), limits.characters);
}

/** The docket cut to fit, saying that the run report itself is whole. */
function clamp(body: string, characters: number): string {
  return clampComment(body, characters, (dropped) =>
    `\n\n> ${dropped} character(s) of this docket are not shown: the body exceeded the ` +
    `${characters}-character comment limit. Nothing was dropped from the run report itself.`);
}
