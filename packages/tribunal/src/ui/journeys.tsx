/**
 * Where this run's subjects parted in the source, read as one story against its
 * siblings.
 *
 * `variance journeys` prints the record per module: the file, its observers,
 * and the regions some of them entered and the rest did not. Printed as it is,
 * the record is mostly the wrong comparison. A button story and a cart story
 * part in `CartContext.tsx` because one is a button and the other is a cart,
 * and a page that listed that under every subject would be a page of
 * component names. The comparison that says something is between the stories
 * of *one* component: `cart-card--removing` against `cart-card--item`, where
 * the only region between them is the click handler — or `product-card--sale`
 * against `product-card--control`, where there is none at all, and the arm is
 * not only rendering the control but executing it.
 *
 * So the pool is cut into families, one per component, and each family is one
 * timeline: a trunk, and a fork at every region where its stories parted, in
 * source order. A region the family agrees on is not a fork, whichever other
 * family it parts from. The columns follow the variation lattice where the run
 * found one, so the trunk is the story nothing varies from and an arm leaves
 * it. The rows here are the divergence points; [`journey-tree.ts`](./journey-tree.ts)
 * folds them into forks and grows the tree, and
 * [`journey-timeline.tsx`](./journey-timeline.tsx) draws it. Nothing is computed that the report did not carry; a row is a
 * filter over `found`.
 *
 * ## The pool is drawn even when nothing parted
 *
 * No row is two different sentences. Over a family of four it is the four
 * taking the same path through every module they share. Over a pool of one it
 * is nothing at all: a parting is two observers of one module taking different
 * paths, and one observer cannot part from anybody. The CLI says which, and so
 * does this.
 */

import type { ReactElement } from 'react';
import { append } from '@variance-authority/core/append';
import type { JourneyRegionRecord, JourneysReport, VariationRecord } from '@variance-authority/report';
import { columnsOf, familyOf, type FamilyColumn } from '../family.js';
import type { BuildDetail } from '../review-types.js';
import { Timeline, forkLabel } from './journey-timeline.js';
import { treeOf } from './journey-tree.js';
import { count } from './text.js';

/** What one column did with one row. `absent` is a module it never entered. */
export type JourneyCell = 'entered' | 'missed' | 'absent';

export interface JourneyRow {
  readonly file: string;
  /** `null` is the module itself: some of the family entered it, the rest did not. */
  readonly region: JourneyRegionRecord | null;
  /** One per column, in column order. */
  readonly cells: readonly JourneyCell[];
}

export interface JourneyFamily {
  readonly name: string;
  readonly columns: readonly FamilyColumn[];
  /** Empty for a family that took one path. */
  readonly rows: readonly JourneyRow[];
}

/**
 * The pool cut into families, each with the rows on which it parted.
 *
 * Families that parted come first, most rows first; the rest by name. A family
 * of one is returned with its one column and no rows, so the panel can count it
 * as what it is — a story with no sibling to compare with — rather than as a
 * family that agreed.
 */
export function familiesOf(
  journeys: JourneysReport,
  variations: readonly VariationRecord[],
): readonly JourneyFamily[] {
  const grouped = new Map<string, { readonly subject: string; readonly member: string }[]>();
  for (const subject of journeys.whole) {
    const { family, member } = familyOf(subject);
    append(grouped, family, { subject, member });
  }

  return [...grouped.entries()]
    .map(([name, members]) => {
      const columns = columnsOf(members, variations);
      return { name, columns, rows: columns.length < 2 ? [] : rowsOf(journeys, columns) };
    })
    .sort((a, b) => b.rows.length - a.rows.length || a.name.localeCompare(b.name));
}

/** The module rows this family is split by: the module itself, then its parted regions. */
function rowsOf(journeys: JourneysReport, columns: readonly FamilyColumn[]): readonly JourneyRow[] {
  const rows: JourneyRow[] = [];
  // Some entered and some did not. A column that never entered the module is
  // `absent` on every region row and is not a split on its own: the module row
  // already says it.
  const splits = (cells: readonly JourneyCell[]): boolean =>
    cells.includes('entered') && cells.includes('missed');

  for (const module of journeys.found) {
    const observers = new Set(module.observers);
    const observed = columns.map((column): JourneyCell => (observers.has(column.subject) ? 'entered' : 'missed'));
    if (splits(observed)) rows.push({ file: module.file, region: null, cells: observed });

    for (const region of module.parted) {
      const entered = new Set(region.entered);
      const missed = new Set(region.missed);
      const cells = columns.map((column): JourneyCell =>
        entered.has(column.subject) ? 'entered' : missed.has(column.subject) ? 'missed' : 'absent',
      );
      if (splits(cells)) rows.push({ file: module.file, region, cells });
    }
  }
  return rows;
}

/** How many families are drawn before the rest are counted. */
const FAMILIES = 6;

/** How many forks of one timeline are drawn before the rest are counted. */
const FORKS = 8;

export function JourneysPanel({ build }: { readonly build: BuildDetail }): ReactElement | null {
  const journeys = build.journeys;
  if (journeys === null) return null;

  const families = familiesOf(journeys, build.variations);
  const parted = families.filter((family) => family.rows.length > 0);
  const agreed = families.filter((family) => family.rows.length === 0 && family.columns.length > 1);
  const alone = families.filter((family) => family.columns.length === 1);
  const unentered = journeys.found.flatMap((module) =>
    module.unentered.map((region) => ({ file: module.file, region })),
  );

  return (
    <section className="va-journeys">
      <h2>Where the subjects took different paths</h2>
      <p className="va-subtitle">
        <Pool journeys={journeys} />
      </p>

      {journeys.whole.length >= 2 ? null : <p className="va-note">{ONE}</p>}

      {parted.slice(0, FAMILIES).map((family) => (
        <Family family={family} key={family.name} />
      ))}
      {parted.length <= FAMILIES ? null : (
        <p className="va-note">
          {count(parted.length - FAMILIES, 'further component')} with stories that took different
          paths, not listed.
        </p>
      )}

      {agreed.length === 0 ? null : (
        <p className="va-note">
          Components whose stories took one path through every module they share:{' '}
          {agreed.map((family, index) => (
            <span key={family.name}>
              {index === 0 ? null : ', '}
              <code>{family.name}</code> ({count(family.columns.length, 'subject')})
            </span>
          ))}
          .
        </p>
      )}
      {alone.length === 0 || journeys.whole.length < 2 ? null : (
        <p className="va-note">
          {count(alone.length, 'subject is', 'subjects are')} the only story of{' '}
          {alone.length === 1 ? 'its' : 'their'} component, so there is nothing to compare{' '}
          {alone.length === 1 ? 'it' : 'them'} with.
        </p>
      )}

      {unentered.length === 0 ? null : (
        <details className="va-journey-unentered">
          <summary>{count(unentered.length, 'region')} no subject entered</summary>
          <ul className="va-journey-rows">
            {unentered.map((entry) => (
              <li key={`${entry.file}:${String(entry.region.startLine)}`}>
                <code>
                  {entry.region.kind} {entry.region.name}
                </code>{' '}
                <span className="va-note">
                  {lines(entry.region)} in <code>{entry.file}</code>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** A pool of one, said apart from a pool that agreed. */
const ONE = 'Only one subject has a complete journal, so there is nothing to compare.';

function Pool({ journeys }: { readonly journeys: JourneysReport }): ReactElement {
  return (
    <>
      {count(journeys.whole.length, 'subject')} of this run{' '}
      {journeys.whole.length === 1 ? 'has' : 'have'} a complete journal, recorded{' '}
      {journeys.commit === undefined ? (
        'outside a checkout'
      ) : (
        <>
          at <code>{journeys.commit.slice(0, 12)}</code>
        </>
      )}
      . Only stories of the same component are compared.{' '}
      {journeys.truncated.length === 0
        ? null
        : `${count(journeys.truncated.length, 'subject')} with a journal that ended early, not counted. `}
      {journeys.unrecorded.length === 0
        ? null
        : `${count(journeys.unrecorded.length, 'subject')} with no journal at all. `}
    </>
  );
}

/** One family: its timeline, and beneath it the forks by number, each region at its full coordinate. */
function Family({ family }: { readonly family: JourneyFamily }): ReactElement {
  const tree = treeOf(family, FORKS);
  const shown = tree.forks.slice(0, FORKS);
  const later = tree.forks.slice(FORKS);

  return (
    <section className="va-band">
      <h3>{family.name}</h3>
      <Timeline family={family} forks={shown} tree={tree} />
      <ol className="va-journey-forks">
        {shown.map((fork, index) => (
          <li key={forkLabel(fork)}>
            <span className="va-timeline-n">{String(index + 1)}</span>
            {[...fork.rows, ...fork.alike].map((row) => (
              <span className="va-journey-region" key={`${row.file}:${row.region === null ? 'module' : String(row.region.startLine)}`}>
                {row.region === null ? (
                  <>
                    the module itself, <code>{row.file}</code>
                  </>
                ) : (
                  <>
                    <code>
                      {row.region.kind} {row.region.name}
                    </code>{' '}
                    <span className="va-note">
                      {lines(row.region)} in <code>{row.file}</code>
                    </span>
                  </>
                )}
              </span>
            ))}
          </li>
        ))}
      </ol>
      {later.length === 0 ? null : (
        <p className="va-note">
          {count(later.length, 'later place')} not drawn: {later.map((fork) => forkLabel(fork)).join(', ')}.
        </p>
      )}
    </section>
  );
}

/** The CLI's line span, so a reader moving between the two sees one coordinate. */
function lines(region: JourneyRegionRecord): string {
  return region.startLine === region.endLine
    ? `line ${String(region.startLine)}`
    : `lines ${String(region.startLine)}–${String(region.endLine)}`;
}
