import { EXIT_CLEAN, exitFor } from '../exit.js';
import type { CommentOptions } from './comment.js';
import type { CauseEntry, Docket } from './docket.js';
import { code, count } from './comment-text.js';
import { takePicture, type Pictures } from './comment-images.js';

/**
 * What the comment shows without expanding anything: the heading, the first few
 * causes, and where to go after looking.
 *
 * Separate from `comment-blocks.ts` because this is the part read on a phone in
 * eight seconds, and every other block is either under the fold or qualifies it.
 */

/**
 * The heading's start. The project is in it because the marker is invisible: two
 * gates put two comments on one pull request, and a reviewer tells them apart here.
 */
export function docketTitle(project: string): string {
  return `## Visual variance in project ${code(project)}`;
}

/**
 * What a reviewer reads before deciding whether to open anything: the count, the
 * first few causes, each with its picture, and where to go.
 *
 * The count and the largest cause come first, because a pull-request notification
 * is opened on a phone. Everything that qualifies the count —
 * every cause, the collateral, what was skipped, what painted the images — is in
 * the fold under it, and stays there rather than being dropped: a reviewer who
 * wants the whole docket opens one element.
 */
export function leadBlocks(
  docket: Docket,
  options: CommentOptions,
  open: readonly OpenCause[],
): readonly string[] {
  const needing = docket.reviewable + docket.failed.length;
  // NEW is said apart from review, because it is a different reason to open the
  // comment: nothing moved, and nobody has yet said what the subject should look like.
  const fresh = docket.fresh === 0 ? '' : `${docket.fresh} subject(s) NEW`;
  // Unstable is said apart from review too: nothing this change did moved it, and
  // nothing a reviewer decides about it settles it.
  const unstable =
    docket.unstable.length === 0 ? '' : `${docket.unstable.length} subject(s) unstable`;
  // An error is said apart from review too: it is about what the run could not
  // read, and accepting a picture does not settle it.
  const errored = docket.erring === 0 ? '' : `${docket.erring} subject(s) logged an error`;
  const besides = [errored, unstable, fresh].filter((part) => part !== '');

  const compared = docket.fresh < options.report.observations.length;
  // Said only over a check that passes, so the heading never calls a red one finished.
  const settled =
    exitFor(options.report) !== EXIT_CLEAN ? '' : compared ? ', no change to review' : ', nothing was compared';

  const title = docketTitle(options.project);
  const heading =
    needing > 0
      ? `${title} — ${[`${needing} subject(s) need review`, ...besides].join(', ')}`
      : besides.length > 0
        ? `${title} — ${besides.join(', ')}${settled}`
        : // Reachable, and the only way to reach it is the case worth naming: a run
          // whose observations are all `unchanged` and whose report never stated
          // what it skipped. `exitFor` calls that review, and a heading claiming
          // zero findings over it would be the tool inventing the reassurance.
          `${title} — this run cannot claim a clean result`;

  const lost = options.lostBaselines;

  return [
    heading,
    ...(lost === undefined ? [] : [lost]),
    ...(open.length > 0 ? openBlocks(docket, open) : withoutCauseLine(docket, lost !== undefined)),
    ...footerBlocks(options, docket.promotable > 0),
  ];
}

/**
 * Causes shown before anything is expanded. Each may cost a picture's height, and
 * the report link stands under the last of them.
 */
const OPEN_CAUSES = 3;

/** A cause shown in the open. */
export interface OpenCause {
  readonly entry: CauseEntry;
  /** Absent when no subject it reaches has a picture that is not shown already. */
  readonly picture?: string;
}

/**
 * The first causes, each with a picture, whose subjects join `shown`.
 *
 * An entry the semantic tier did not name stays in the fold: "the largest region"
 * is a size, and a size on the first screen reads as a cause. The docket ranks
 * those last, so what opens is always the docket's own beginning.
 */
export function openCauses(docket: Docket, pictures: Pictures, shown: Set<string>): readonly OpenCause[] {
  return docket.causes
    .slice(0, OPEN_CAUSES)
    .filter(({ namedIn }) => namedIn.length > 0)
    .map((entry) => {
      const picture = takePicture(entry.subjects, shown, pictures);
      return picture === undefined ? { entry } : { entry, picture };
    });
}

/** Each open cause as its line and its picture, then a count of the causes that are not open. */
function openBlocks(docket: Docket, open: readonly OpenCause[]): readonly string[] {
  const rest = docket.causes.length - open.length;

  return [
    ...open.flatMap(({ entry, picture }) => {
      const label = entry.named ? code(entry.label) : entry.label;
      const at = entry.files[0] === undefined ? '' : ` at ${code(entry.files[0])}`;
      return [`Cause: **${label}**${at}`, ...(picture === undefined ? [] : [picture])];
    }),
    ...(rest > 0 ? [count(rest, 'more cause')] : []),
  ];
}

/**
 * The first reason nothing could be compared, when no cause was named. With
 * `lost`, the line above already says why a `new` subject was not, so that
 * reason is left to the fold.
 */
function withoutCauseLine(docket: Docket, lost: boolean): readonly string[] {
  const group = docket.withoutCause.find(({ verdict }) => !lost || verdict !== 'new');
  return group === undefined
    ? []
    : [`**${group.verdict}** — ${count(group.subjects.length, 'subject')}: ${group.because}`];
}

/**
 * Where to look, and what to do after looking.
 *
 * With no report to link there is no line for it: a command would need the run's
 * files, which a reviewer on a pull request does not have. How to accept is left
 * out when `accept` would promote nothing: a step that would be refused is not
 * one to offer.
 */
function footerBlocks(options: CommentOptions, promotes: boolean): readonly string[] {
  const lines = [
    ...(options.runUrl === undefined ? [] : [`[Full report and images](${options.runUrl})`]),
    ...(options.toAccept === undefined || !promotes ? [] : [`To accept: ${options.toAccept}`]),
  ];
  return lines.length === 0 ? [] : [lines.join('  \n')];
}
