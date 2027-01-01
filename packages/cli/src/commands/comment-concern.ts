import { movedUnreached } from '@variance-authority/report';
import { cappedItems, code, count } from './comment-text.js';
import type { CommentLimits } from './comment.js';
import type { Pictures } from './comment-images.js';
import type { Docket } from './docket.js';
import type { CliRunReport } from './run-report.js';

/** What the walk in `report.reach` says about the changes no other block explains. */
export interface Concern {
  /** Changed subjects no import path leads to. */
  readonly unreached: readonly string[];
  /** The few of them pictured here. The lead's picture is already above. */
  readonly pictured: readonly string[];
  /** The sentence for changes nothing could be said about, when the walk refused. */
  readonly unchecked?: string;
}

export function concernOf(
  report: CliRunReport,
  docket: Docket,
  limits: CommentLimits,
  lead: string | undefined,
): Concern {
  const { reach } = report;
  if (reach === undefined) return { unreached: [], pictured: [] };

  // Unstable moves with nothing changed, and a moved identity has its own block.
  const explained = new Set([
    ...docket.unstable.map(({ subject }) => subject),
    ...docket.moves.flatMap(({ changed }) => changed),
  ]);
  const asked = report.observations.filter(({ subject }) => !explained.has(subject));

  if (reach.subjects === undefined) {
    const changed = asked.filter(({ verdict }) => verdict === 'changed').length;
    if (changed === 0) return { unreached: [], pictured: [] };
    const why = reach.whole === undefined ? '' : `: ${code(reach.whole)}`;
    return {
      unreached: [],
      pictured: [],
      unchecked: `Whether this pull request reaches the ${count(changed, 'changed subject')} was not checked${why}`,
    };
  }

  const unreached = asked.filter((entry) => movedUnreached(entry, reach)).map(({ subject }) => subject);
  return { unreached, pictured: unreached.filter((subject) => subject !== lead).slice(0, limits.subjects) };
}

/**
 * The changed subjects no import path leads to from this pull request. An import
 * is all the walk follows, so the claim stops there. A walk that refused the
 * diff says so: silence would read as everything traced.
 */
export function concernBlocks(concern: Concern, limits: CommentLimits, pictures: Pictures): readonly string[] {
  const { unreached, pictured, unchecked } = concern;
  if (unchecked !== undefined) return [unchecked];
  if (unreached.length === 0) return [];

  return [
    '### No import path from this pull request',
    [
      `${count(unreached.length, 'subject')} changed, and the run found no import path from the files ` +
        'this pull request edits to the components the baseline records. Find what moved it before you ' +
        'accept: data, a font, a clock, a file read without an import, or one the suite\'s `ignore` names.',
      '',
      ...cappedItems(unreached, limits.causes, (subject) => `- ${code(subject)}`),
    ].join('\n'),
    ...pictured.flatMap((subject) => pictures(subject) ?? []),
  ];
}
