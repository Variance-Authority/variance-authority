import { EXIT_CLEAN, exitFor } from '../exit.js';
import { FOLD_TITLE } from './comment-blocks.js';
import type { CommentLimits, CommentOptions } from './comment.js';
import type { CauseEntry, Docket } from './docket.js';
import { code, count } from './comment-text.js';
import type { Pictures } from './comment-images.js';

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
  pictures: Pictures,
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
    ...(open.length > 0 ? openBlocks(docket, open, pictures) : withoutCauseLine(docket, lost !== undefined)),
    ...footerBlocks(options, docket.promotable > 0),
  ];
}

/** A cause shown in the open, and the subject that pictures it. */
export interface OpenCause {
  readonly entry: CauseEntry;
  /** Absent when an earlier cause already pictures every subject this one reaches. */
  readonly subject?: string;
}

/**
 * The first causes, each with a subject no earlier one took, so that no picture
 * is shown twice.
 *
 * An entry the semantic tier did not name stays in the fold: "the largest region"
 * is a size, and a size on the first screen reads as a cause. The docket ranks
 * those last, so what opens is always the docket's own beginning.
 */
export function openCauses(docket: Docket, limits: CommentLimits): readonly OpenCause[] {
  const taken = new Set<string>();
  return docket.causes
    .slice(0, limits.open)
    .filter(({ namedIn }) => namedIn.length > 0)
    .map((entry) => {
      const subject = entry.subjects.find((candidate) => !taken.has(candidate));
      if (subject === undefined) return { entry };
      taken.add(subject);
      return { entry, subject };
    });
}

/**
 * Each open cause as its line and its picture. The first line counts every other
 * cause; once several are open, the last counts only those left in the fold.
 */
function openBlocks(docket: Docket, open: readonly OpenCause[], pictures: Pictures): readonly string[] {
  const others = docket.causes.length - 1;
  const folded = docket.causes.length - open.length;

  return [
    ...open.flatMap(({ entry, subject }, index) => {
      const label = entry.named ? code(entry.label) : entry.label;
      const at = entry.files[0] === undefined ? '' : ` at ${code(entry.files[0])}`;
      const more = index === 0 && others > 0 ? `, and ${count(others, 'more cause')}` : '';
      const picture = subject === undefined ? undefined : pictures(subject);
      return [`Cause: **${label}**${at}${more}`, ...(picture === undefined ? [] : [picture])];
    }),
    ...(open.length > 1 && folded > 0
      ? [`${count(folded, 'more cause')} not shown here, under **${FOLD_TITLE}**.`]
      : []),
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
