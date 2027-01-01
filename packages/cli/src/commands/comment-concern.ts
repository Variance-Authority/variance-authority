import { leadSubject } from './comment-lead.js';
import { cappedItems, code, count } from './comment-text.js';
import type { CommentLimits } from './comment.js';
import type { Pictures } from './comment-images.js';
import type { Docket } from './docket.js';
import type { CliRunReport } from './run-report.js';

/**
 * The changed subjects no import path leads to from this pull request, from the
 * walk in `report.reach`. An import is all it follows, so the claim stops there.
 *
 * A walk that refused the diff says so: silence would read as everything traced.
 */
export function concernBlocks(
  report: CliRunReport,
  docket: Docket,
  limits: CommentLimits,
  pictures: Pictures,
): readonly string[] {
  const { reach } = report;
  if (reach === undefined) return [];

  // Unstable moves with nothing changed, and a moved identity has its own block.
  const explained = new Set([
    ...docket.unstable.map(({ subject }) => subject),
    ...docket.moves.flatMap(({ changed }) => changed),
  ]);
  const asked = report.observations
    .filter(({ subject, verdict }) => verdict === 'changed' && !explained.has(subject))
    .map(({ subject }) => subject);

  const { subjects } = reach;
  if (subjects === undefined) {
    if (asked.length === 0) return [];
    const why = reach.whole === undefined ? '' : `: ${code(reach.whole)}`;
    return [`Whether this pull request reaches the ${count(asked.length, 'changed subject')} was not checked${why}`];
  }

  // A subject `reach` leaves out has a baseline that recorded no components.
  const unreached = asked.filter((subject) => subjects[subject]?.reached === false);
  if (unreached.length === 0) return [];

  const lead = leadSubject(docket);
  const shown = unreached
    .filter((subject) => subject !== lead)
    .slice(0, limits.subjects)
    .flatMap((subject) => pictures(subject) ?? []);

  return [
    '### No import path from this pull request',
    [
      `${count(unreached.length, 'subject')} changed, and no import path leads from the files this ` +
        'pull request edits to the components the baseline records. Find what moved it before you ' +
        'accept: data, a font, a clock, or a file read without an import.',
      '',
      ...cappedItems(unreached, limits.causes, (subject) => `- ${code(subject)}`),
    ].join('\n'),
    ...shown,
  ];
}
