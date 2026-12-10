import { widenedFrom, type RenderIdentity } from '@variance-authority/core/format';
import { identityFrom } from '@variance-authority/raster';
import type { ObservationRecord } from '@variance-authority/report';
import type { D1Like, D1PreparedLike } from './bindings.js';
import { SHOWN, SHOWS_BUILD } from './catalog.js';
import { familyOf } from './family.js';
import { fromOf, fromText } from './kept-from.js';
import { number, optionalNumber, optionalText, text, type Row } from './review-rows.js';
import { HELD } from './subjects.js';

/**
 * What a subject can be compared with: its own kept pictures, and its variants.
 *
 * A build answers one pair, the one its run compared. This read answers the
 * others, and keeps nothing: a picture leaves it with its build or its baseline.
 */

/** The most builds one page holds. */
export const VERSIONS_LIMIT = 500;

const VERSIONS_PAGE = 100;

export interface KeptPicture {
  /** What to ask the catalog's picture route for. Two places can keep one picture. */
  readonly id: string;
  /** The place that keeps it, as `fromText` writes it. */
  readonly from: string;
  readonly side: 'baseline' | 'before' | 'after';
  /** A baseline's label. Absent when it has none. */
  readonly label?: string;
  /** The build that keeps it. For a baseline, the kept build it was approved in, else the oldest that drew the same picture. */
  readonly build?: string;
  readonly commit?: string;
  readonly branch?: string;
  readonly at: string;
  /** What drew it. Absent for a before its run says another machine drew. */
  readonly renderer?: RenderIdentity;
  /** How the renderer of such a before differs from its build's, as the run wrote it: `field before → after`. */
  readonly moved?: readonly string[];
  readonly size?: { readonly width: number; readonly height: number };
}

export interface CatalogVersions {
  /** On the first page the baselines, one without a label first. Then each build's after and before, newest build first. */
  readonly pictures: readonly KeptPicture[];
  /**
   * The subject's widths, the other stories of its component, and what the
   * latest build that has it read as its variation or its parent. Each has the
   * picture the catalog shows for it, or none when none is kept. Absent after the first page.
   */
  readonly variants?: readonly { readonly subject: string; readonly picture?: KeptPicture }[];
  /** What to pass as `after` for older builds. Absent on the last page. */
  readonly next?: string;
}

export interface VersionsQuery {
  readonly subject: string;
  /** The id of a picture to list whichever page its build is on. */
  readonly picture?: string | undefined;
  /** The {@link KeptPicture.from} to prefer, when more than one place keeps that picture. */
  readonly from?: string | undefined;
  readonly after?: VersionsCursor | undefined;
  readonly limit?: number | undefined;
}

/** The time and the id of the last build read. */
export type VersionsCursor = readonly [atMs: number, build: string];

export async function readVersions(
  db: D1Like,
  project: string,
  { subject, picture = '', from = '', after, limit = VERSIONS_PAGE }: VersionsQuery,
): Promise<CatalogVersions> {
  const [atMs, build] = after ?? [Number.MAX_SAFE_INTEGER, ''];
  const base = widenedFrom(subject) ?? subject;
  const { family } = familyOf(base);
  // An id with no `--` has no stories beside it, only widths.
  const [first, past] = family === base ? [`${base}@`, `${base}A`] : [`${family}--`, `${family}-.`];
  const preferred = fromOf(from);
  // Neither grows with the builds, so a page of older ones does not repeat them.
  const firstPage = (): D1PreparedLike[] => [
    db
      .prepare(
        `SELECT ${BASELINE}
           FROM baselines k ${DREW}
          WHERE k.project = ?1 AND k.subject = ?2 AND k.object_key IS NOT NULL
          ORDER BY k.label <> '', k.label, k.at_ms DESC, k.identity_digest`,
      )
      .bind(project, subject),
    db
      .prepare(
        // `CROSS JOIN` holds the order. SQLite's own choice reads the variations of every kept build.
        `WITH latest AS (
           SELECT build FROM build_subjects WHERE project = ?1 AND subject = ?2
            ORDER BY at_ms DESC, build DESC LIMIT 1),
         near AS (
           SELECT subject, 0 AS read FROM subjects WHERE project = ?1 AND subject >= ?4 AND subject < ?5
           UNION ALL SELECT ?3, 0
           UNION ALL SELECT v.parent, 1 FROM latest CROSS JOIN build_variations v
                      WHERE v.project = ?1 AND v.build = latest.build AND v.subject = ?2
           UNION ALL SELECT v.subject, 1 FROM latest CROSS JOIN build_variations v
                      WHERE v.project = ?1 AND v.build = latest.build AND v.parent = ?2),
         page AS (
           SELECT subjects.subject, max(near.read) AS read, ${SHOWN}
             FROM near CROSS JOIN subjects ON subjects.project = ?1 AND subjects.subject = near.subject
            WHERE subjects.subject <> ?2 AND (${HELD})
            GROUP BY subjects.subject)
         SELECT page.subject, page.read, 'after' AS side, d.after_key AS id, NULL AS digest,
                NULL AS label, b.build, b."commit", b.branch, b.at,
                coalesce(d.candidate_identity, b.identity) AS renderer,
                d.candidate_width AS width, d.candidate_height AS height
           FROM page
           LEFT JOIN build_subjects d ON d.project = ?1 AND d.build = page.drawn AND d.subject = page.subject
           LEFT JOIN builds b ON b.project = ?1 AND b.build = page.drawn
          WHERE ${SHOWS_BUILD}
         UNION ALL
         SELECT page.subject, page.read, ${BASELINE}
           FROM page JOIN baselines k ON k.rowid = page.baseline ${DREW}
          WHERE NOT ${SHOWS_BUILD}
          ORDER BY 1`,
      )
      .bind(project, subject, base, first, past),
  ];
  const [builds, named, baselines, related] = await db.batch<Row>([
    db
      .prepare(
        `${BUILDS} AND (s.at_ms, s.build) < (?3, ?4)
          ORDER BY s.at_ms DESC, s.build DESC LIMIT ?5`,
      )
      .bind(project, subject, atMs, build, limit + 1),
    db
      .prepare(
        `${BUILDS} AND (s.after_key = ?3 OR s.before_key = ?3)
          ORDER BY s.build = ?4 DESC, s.at_ms DESC, s.build DESC LIMIT 1`,
      )
      .bind(project, subject, picture, preferred === undefined || preferred.side === 'baseline' ? '' : preferred.build),
    ...(after === undefined ? firstPage() : []),
  ]);

  const rows = builds?.results ?? [];
  const page = rows.slice(0, limit);
  const last = rows.length > limit ? page.at(-1) : undefined;
  const asked = (named?.results ?? []).filter((row) => !page.some((each) => each['build'] === row['build']));
  return {
    pictures: [...(baselines?.results ?? []).map(toPicture), ...[...page, ...asked].flatMap(sidesOf)],
    ...(related === undefined
      ? {}
      : {
          variants: related.results
            .map((row) => ({ row, subject: text(row, 'subject', WHAT) }))
            // The range of widths also holds an id that has an `@` and no width.
            .filter((each) => family !== base || each.row['read'] === 1 || (widenedFrom(each.subject) ?? each.subject) === base)
            .map(({ row, subject: variant }) => ({
              subject: variant,
              ...(optionalText(row, 'id', WHAT) === undefined ? {} : { picture: toPicture(row) }),
            })),
        }),
    ...(last === undefined ? {} : { next: JSON.stringify([number(last, 'at_ms', WHAT), text(last, 'build', WHAT)]) }),
  };
}

const WHAT = 'a kept picture';

/**
 * The kept build a baseline is from. Of those that drew its picture: one with its
 * renderer, then the last one approved, then the oldest, for a baseline no approval made.
 */
const DREW = `
  LEFT JOIN builds b ON b.project = k.project AND b.build = (
    SELECT s.build FROM build_subjects s JOIN builds e ON e.project = s.project AND e.build = s.build
     WHERE s.after_key = k.object_key AND s.project = k.project AND s.subject = k.subject
     ORDER BY coalesce(s.candidate_identity, e.identity) = k.identity DESC,
              (SELECT max(c.seq) FROM changelog c
                WHERE c.project = s.project AND c.subject = s.subject AND c.build = s.build) DESC NULLS LAST,
              s.at_ms, s.build LIMIT 1)`;

const BASELINE = `'baseline' AS side, k.object_key AS id, k.identity_digest AS digest,
  nullif(k.label, '') AS label, b.build, b."commit", b.branch, k.at, k.identity AS renderer, k.width, k.height`;

const BUILDS = `
  SELECT s.build, s.at_ms, s.after_key, s.before_key, b."commit", b.branch, b.at,
         coalesce(s.candidate_identity, b.identity) AS renderer, s.signals,
         s.candidate_width, s.candidate_height, s.baseline_width, s.baseline_height
    FROM build_subjects s JOIN builds b ON b.project = s.project AND b.build = s.build
   WHERE s.project = ?1 AND s.subject = ?2 AND (s.after_key IS NOT NULL OR s.before_key IS NOT NULL)`;

/** The pictures one build keeps of the subject, the after first. */
function sidesOf(row: Row): readonly KeptPicture[] {
  const signals = JSON.parse(optionalText(row, 'signals', WHAT) ?? '{}') as NonNullable<ObservationRecord['signals']>;
  return (['after', 'before'] as const).flatMap((side) => {
    const id = row[`${side}_key`];
    if (id === null) return [];
    const size = side === 'after' ? 'candidate' : 'baseline';
    const another = side === 'before' && signals.identity === 'machine';
    const picture = toPicture({
      ...row,
      id,
      side,
      label: null,
      renderer: another ? null : row['renderer'],
      width: row[`${size}_width`],
      height: row[`${size}_height`],
    });
    return another && signals.moved !== undefined ? { ...picture, moved: signals.moved } : picture;
  });
}

function toPicture(row: Row): KeptPicture {
  const side = text(row, 'side', WHAT) as KeptPicture['side'];
  const renderer = identityFrom(JSON.parse(optionalText(row, 'renderer', WHAT) ?? 'null'));
  const label = optionalText(row, 'label', WHAT);
  const build = optionalText(row, 'build', WHAT);
  const commit = optionalText(row, 'commit', WHAT);
  const branch = optionalText(row, 'branch', WHAT);
  const width = optionalNumber(row, 'width', WHAT);
  const height = optionalNumber(row, 'height', WHAT);
  return {
    id: text(row, 'id', WHAT),
    from: fromText(
      side === 'baseline'
        ? { side, renderer: text(row, 'digest', WHAT), label: label ?? '' }
        : { side, build: text(row, 'build', WHAT) },
    ),
    side,
    ...(label === undefined ? {} : { label }),
    ...(build === undefined ? {} : { build }),
    ...(commit === undefined ? {} : { commit }),
    ...(branch === undefined ? {} : { branch }),
    at: text(row, 'at', WHAT),
    ...(renderer === null ? {} : { renderer }),
    ...(width === undefined || height === undefined ? {} : { size: { width, height } }),
  };
}
