import { type ReachReport, movedUnreached } from '@variance-authority/report';
import { cappedItems, code, count } from './comment-text.js';
import type { CommentLimits } from './comment.js';
import { takePicture, type Pictures } from './comment-images.js';
import type { Docket } from './docket.js';
import type { CliRunReport } from './run-report.js';

/** What the walk in `report.reach` says about the changes no other block explains. */
export interface Concern {
  /** Changed subjects no import path leads to. */
  readonly unreached: readonly string[];
  /** The ref the walk read the edited files against. The caller chose it. */
  readonly against?: string;
  /** The picture of each of the few shown here. An open cause's picture is already above. */
  readonly pictured: ReadonlyMap<string, string>;
  /** The sentence for changes nothing could be said about, when the walk refused. */
  readonly unchecked?: string;
}

/** Subjects no edit has to answer for: unstable moves with nothing changed, and a moved identity has its own block. */
export function explainedOf(docket: Docket): ReadonlySet<string> {
  return new Set([
    ...docket.unstable.map(({ subject }) => subject),
    ...docket.moves.flatMap(({ changed }) => changed),
  ]);
}

/** The changed subjects the walk found no import path to, and nothing else explains. */
export function unreachedOf(report: CliRunReport, docket: Docket, reach: ReachReport): readonly string[] {
  const explained = explainedOf(docket);
  return report.observations
    .filter((entry) => !explained.has(entry.subject) && movedUnreached(entry, reach))
    .map(({ subject }) => subject);
}

/** Its pictures' subjects join `shown`. */
export function concernOf(
  report: CliRunReport,
  docket: Docket,
  limits: CommentLimits,
  pictures: Pictures,
  shown: Set<string>,
): Concern {
  const { reach } = report;
  if (reach === undefined) return { unreached: [], pictured: new Map() };

  if (reach.subjects === undefined) {
    const explained = explainedOf(docket);
    const changed = report.observations.filter(({ subject, verdict }) => verdict === 'changed' && !explained.has(subject)).length;
    if (changed === 0) return { unreached: [], pictured: new Map() };
    const why = reach.whole === undefined ? '' : `: ${code(reach.whole)}`;
    return {
      unreached: [],
      pictured: new Map(),
      unchecked:
        `Whether the files changed since ${code(reach.against)} reach the ` +
        `${count(changed, 'changed subject')} was not checked${why}`,
    };
  }

  const unreached = unreachedOf(report, docket, reach);
  const pictured = new Map<string, string>();
  for (const subject of unreached.slice(0, limits.causes)) {
    if (pictured.size >= limits.subjects) break;
    const taken = takePicture([subject], shown, pictures);
    if (taken !== undefined) pictured.set(subject, taken.picture);
  }
  return { unreached, pictured, against: reach.against };
}

/**
 * The changed subjects no import path leads to from the edited files. An import
 * is all the walk follows, so the claim stops there. A walk that refused the
 * diff says so: silence would read as everything traced.
 */
export function concernBlocks(concern: Concern, limits: CommentLimits): readonly string[] {
  const { unreached, pictured, against, unchecked } = concern;
  if (unchecked !== undefined) return [unchecked];
  if (unreached.length === 0 || against === undefined) return [];

  return [
    '### No import path from the edited files',
    [
      `${count(unreached.length, 'subject')} changed, and the run found no import path from the files ` +
        `changed since ${code(against)} to the components the baseline records. Find what moved it before you ` +
        'accept: data, a font, a clock, a file read without an import, or an edited file the walk does not follow: ' +
        'one the suite\'s `ignore` names, or one outside the source index.',
      '',
      ...cappedItems(unreached, limits.causes, (subject) => {
        const picture = pictured.get(subject);
        return picture === undefined ? `- ${code(subject)}` : `- ${code(subject)}\n\n  ${picture}\n`;
      }),
    ].join('\n'),
  ];
}
