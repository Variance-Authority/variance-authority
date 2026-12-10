import type { ObservationRecord, SubjectOrigin } from '@variance-authority/report';
import type { D1Like, R2Like } from './bindings.js';
import { placeFrom, type CatalogPlace } from './catalog-place.js';
import { number, optionalText, text, type Row } from './review-rows.js';
import { recordedImage } from './objects.js';
import { HELD, pictureHeld } from './subjects.js';

/**
 * Everything this deployment knows a project has, read a page at a time.
 *
 * Every other read here starts from a build and answers what it changed. This
 * one starts from the project: each subject once, wherever it was last seen. It
 * retains nothing of its own, so it lists what the sweep left.
 */

/** The most subjects one page holds. */
export const CATALOG_LIMIT = 500;

const CATALOG_PAGE = 200;

export interface CatalogItem extends CatalogPlace {
  readonly subject: string;
  /** Absent when no run and no baseline stated one. */
  readonly origin?: SubjectOrigin;
  /** The latest kept build that observed it. Absent when only a baseline holds it. */
  readonly latest?: {
    readonly build: string;
    readonly branch?: string;
    readonly at: string;
    readonly verdict: ObservationRecord['verdict'];
  };
  /**
   * The picture to show: the latest build's, then the newest baseline's, one
   * without a label first, then the newest an earlier build kept, because a run
   * may upload none for a subject that did not change. Absent when this deployment holds none of them.
   */
  readonly picture?: {
    /** What to ask {@link Catalog.picture} for. */
    readonly id: string;
    /** The build that kept it. Absent when it is a baseline's. */
    readonly build?: string;
    /** For a baseline's, a kept build that drew the same picture, the approved one first. Absent when none is known. */
    readonly sameAs?: string;
  };
  /** Why there is no picture. Present exactly when {@link picture} is absent. */
  readonly missing?: MissingPicture;
  /** How many concerns were ever raised on it, in any state. */
  readonly notes: number;
}

/**
 * - `expired`: the sweep removed `build`, the last removed one that had a picture.
 * - `elsewhere`: the latest run found it unchanged from a baseline, and none is kept here.
 * - `not-sent`: the latest run sent no new one, and no removed build is known to have had one.
 * - `unknown`: none of these can be established.
 */
export type MissingPicture =
  | { readonly because: 'expired'; readonly build: string }
  | { readonly because: 'elsewhere' | 'not-sent' | 'unknown' };

export interface CatalogPage {
  readonly items: readonly CatalogItem[];
  /** What to pass as `after` for the next page. Absent on the last one. */
  readonly next?: string;
  /** When the oldest kept build ran. Absent when no build is kept. */
  readonly buildsSince?: string;
}

export interface CatalogQuery {
  /** Words that must each be in the id, title, name, address, file or a component. */
  readonly query?: string | undefined;
  readonly after?: CatalogCursor | undefined;
  readonly limit?: number | undefined;
}

/** The place and the id of the last subject read. */
export type CatalogCursor = readonly [place: string, subject: string];

export interface Catalog {
  page(query: CatalogQuery): Promise<CatalogPage>;
  /** One subject's picture, or `null` when that subject has no such picture. */
  picture(subject: string, picture: string): Promise<ArrayBuffer | null>;
}

export function createCatalog({
  db,
  bucket,
  project,
}: {
  readonly db: D1Like;
  readonly bucket: R2Like;
  readonly project: string;
}): Catalog {
  return {
    async page({ query = '', after = ['', ''], limit = CATALOG_PAGE }) {
      const words = query.split(/\s+/).filter((word) => word !== '');
      // `instr`, because D1 refuses a `LIKE` pattern over 50 bytes and a file
      // path is longer. One more row than the page says whether there is a next.
      const [listed, oldest] = await db.batch<Row>([
        db
          .prepare(
            `WITH page AS (
               SELECT subject, place, origin, expired_build,
                      ${SHOWN}
                 FROM subjects
                WHERE project = ?1 AND (place, subject) > (?2, ?3)
                  AND NOT EXISTS (
                        SELECT 1 FROM json_each(?4) word
                         WHERE instr(lower(subject || char(10)
                                 || coalesce(origin ->> 'title', '') || char(10)
                                 || coalesce(origin ->> 'name', '') || char(10)
                                 || coalesce(origin ->> 'address', '') || char(10)
                                 || coalesce(origin ->> 'file', '') || char(10)
                                 || coalesce(components, '')), lower(word.value)) = 0)
                  AND (${HELD})
                ORDER BY place, subject LIMIT ?5)
             SELECT page.subject, page.place, page.origin, page.build, b.branch, b.at, s.verdict,
                    CASE WHEN ${SHOWS_BUILD} THEN d.after_key ELSE k.object_key END AS picture,
                    CASE WHEN ${SHOWS_BUILD} THEN page.drawn END AS drawn,
                    CASE WHEN NOT ${SHOWS_BUILD} THEN ${DREW_BASELINE} END AS same_as,
                    page.expired_build, b.retention, s.signals ->> 'pixels' AS pixels,
                    (SELECT count(*) FROM concerns c WHERE c.project = ?1 AND c.subject = page.subject) AS notes
               FROM page
               LEFT JOIN builds b ON b.project = ?1 AND b.build = page.build
               LEFT JOIN build_subjects s
                 ON s.project = ?1 AND s.build = page.build AND s.subject = page.subject
               LEFT JOIN build_subjects d
                 ON d.project = ?1 AND d.build = page.drawn AND d.subject = page.subject
               LEFT JOIN baselines k ON k.rowid = page.baseline
              ORDER BY page.place, page.subject`,
          )
          .bind(project, after[0], after[1], JSON.stringify(words), limit + 1),
        db.prepare('SELECT at FROM builds WHERE project = ? ORDER BY at_ms LIMIT 1').bind(project),
      ]);

      const rows = listed?.results ?? [];
      const last = rows.length > limit ? rows[limit - 1] : undefined;
      const since = oldest?.results[0];
      return {
        items: rows.slice(0, limit).map(toItem),
        ...(last === undefined
          ? {}
          : { next: JSON.stringify([text(last, 'place', WHAT), text(last, 'subject', WHAT)]) }),
        ...(since === undefined ? {} : { buildsSince: text(since, 'at', 'a build') }),
      };
    },

    async picture(subject, picture) {
      const held = await db
        .prepare(`SELECT 1 AS held WHERE ${pictureHeld('?1', '?2', '?3')}`)
        .bind(project, subject, picture)
        .first<Row>();
      return held === null ? null : recordedImage(bucket, picture, `the catalog has a picture of ${subject}`);
    },
  };
}

/** The newest kept build that has the subject of a `subjects` row, and meets `also`. */
const newestBuild = (also: string): string => `(
  SELECT s.build FROM build_subjects s
   WHERE s.project = subjects.project AND s.subject = subjects.subject ${also}
   ORDER BY s.at_ms DESC, s.build DESC LIMIT 1)`;

/** SQL columns of a `subjects` row that decide which picture stands for it: see {@link CatalogItem.picture}. */
export const SHOWN = `
  ${newestBuild('')} AS build,
  ${newestBuild('AND s.after_key IS NOT NULL')} AS drawn,
  (SELECT b.rowid FROM baselines b
    WHERE b.project = subjects.project AND b.subject = subjects.subject AND b.object_key IS NOT NULL
    ORDER BY b.label <> '', b.at_ms DESC LIMIT 1) AS baseline`;

/** SQL over a `page` with {@link SHOWN}: whether the picture is the `drawn` build's, not the baseline's. */
export const SHOWS_BUILD = '(coalesce(page.drawn = page.build, 0) OR page.baseline IS NULL)';

const SAME_BYTES = 's.after_key = k.object_key';
/** An accept encodes the picture again, so a run's bytes may differ from its baseline's. */
const SAME_DOCUMENT = 's.candidate_document_digest = k.document_digest';
const SAME_RENDERER = 'coalesce(s.candidate_identity, e.identity) = k.identity';

const oldestWith = (same: string): string => `
  (SELECT s.build FROM build_subjects s CROSS JOIN builds e ON e.project = s.project AND e.build = s.build
    WHERE s.project = k.project AND s.subject = k.subject AND s.after_key IS NOT NULL AND ${same} AND ${SAME_RENDERER}
    ORDER BY s.at_ms, s.build LIMIT 1)`;

/**
 * SQL: a kept build that drew the picture of baseline `k`: the last one approved, or
 * else the oldest with its bytes, or else the oldest of its document. Each stops at
 * its first match, so builds that repeat the picture cost nothing. `CROSS JOIN`
 * holds the order.
 */
export const DREW_BASELINE = `coalesce(
  (SELECT s.build FROM changelog c
     CROSS JOIN build_subjects s ON s.project = c.project AND s.build = c.build AND s.subject = c.subject
     CROSS JOIN builds e ON e.project = s.project AND e.build = s.build
    WHERE c.project = k.project AND c.subject = k.subject AND s.after_key IS NOT NULL
      AND (${SAME_BYTES} OR ${SAME_DOCUMENT}) AND ${SAME_RENDERER}
    ORDER BY c.at_ms DESC, c.seq DESC LIMIT 1),
  ${oldestWith(SAME_BYTES)},
  ${oldestWith(SAME_DOCUMENT)})`;

const WHAT = 'a catalog subject';

function toItem(row: Row): CatalogItem {
  const origin = optionalText(row, 'origin', WHAT);
  const build = optionalText(row, 'build', WHAT);
  const branch = optionalText(row, 'branch', WHAT);
  const picture = optionalText(row, 'picture', WHAT);
  const drawn = optionalText(row, 'drawn', WHAT);
  const sameAs = optionalText(row, 'same_as', WHAT);
  return {
    subject: text(row, 'subject', WHAT),
    ...placeFrom(text(row, 'place', WHAT)),
    ...(origin === undefined ? {} : { origin: JSON.parse(origin) as SubjectOrigin }),
    ...(build === undefined
      ? {}
      : {
          latest: {
            build,
            ...(branch === undefined ? {} : { branch }),
            at: text(row, 'at', WHAT),
            verdict: text(row, 'verdict', WHAT) as ObservationRecord['verdict'],
          },
        }),
    ...(picture === undefined
      ? { missing: missingFrom(row) }
      : {
          picture: {
            id: picture,
            ...(drawn === undefined ? {} : { build: drawn }),
            ...(sameAs === undefined ? {} : { sameAs }),
          },
        }),
    notes: number(row, 'notes', WHAT),
  };
}

function missingFrom(row: Row): MissingPicture {
  const expired = optionalText(row, 'expired_build', WHAT);
  if (expired !== undefined && expired !== '') return { because: 'expired', build: expired };
  if (optionalText(row, 'pixels', WHAT) === 'unobservable') return { because: 'not-sent' };
  // A durable run leaves out the picture of an unchanged subject, because its store has
  // the baseline. Had that store been this one, the baseline would be the picture.
  const stored = optionalText(row, 'retention', WHAT) === 'durable' && optionalText(row, 'verdict', WHAT) === 'unchanged';
  if (stored) return { because: 'elsewhere' };
  return { because: expired === undefined ? 'unknown' : 'not-sent' };
}
