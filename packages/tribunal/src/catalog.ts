import type { ObservationRecord, SubjectOrigin } from '@variance-authority/report';
import type { D1Like, R2Like } from './bindings.js';
import { HELD, placeFrom, type CatalogPlace } from './catalog-place.js';
import { ReviewError, optionalText, text, type Row } from './review-rows.js';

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
   * Names the picture to ask {@link Catalog.picture} for: the latest build's, or
   * the newest baseline's where that build kept none. Absent when neither is here.
   */
  readonly picture?: string;
}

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
               SELECT subject, place, origin,
                      (SELECT s.build FROM build_subjects s
                         JOIN builds b ON b.project = s.project AND b.build = s.build
                        WHERE s.project = subjects.project AND s.subject = subjects.subject
                        ORDER BY b.at_ms DESC, b.build DESC LIMIT 1) AS build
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
                    coalesce(s.after_key,
                      (SELECT object_key FROM baselines
                        WHERE project = ?1 AND subject = page.subject AND object_key IS NOT NULL
                        ORDER BY label <> '', at_ms DESC LIMIT 1)) AS picture
               FROM page
               LEFT JOIN builds b ON b.project = ?1 AND b.build = page.build
               LEFT JOIN build_subjects s
                 ON s.project = ?1 AND s.build = page.build AND s.subject = page.subject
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
        .prepare(
          `SELECT 1 AS held
            WHERE EXISTS (SELECT 1 FROM build_subjects WHERE after_key = ?3 AND project = ?1 AND subject = ?2)
               OR EXISTS (SELECT 1 FROM baselines WHERE object_key = ?3 AND project = ?1 AND subject = ?2)`,
        )
        .bind(project, subject, picture)
        .first<Row>();
      if (held === null) return null;

      const object = await bucket.get(picture);
      if (object === null) {
        throw new ReviewError(
          `the picture of ${subject} is recorded at \`${picture}\` and the bucket has no such ` +
            'object. That is damage to this deployment, not a subject without a picture',
        );
      }
      return object.arrayBuffer();
    },
  };
}

const WHAT = 'a catalog subject';

function toItem(row: Row): CatalogItem {
  const origin = optionalText(row, 'origin', WHAT);
  const build = optionalText(row, 'build', WHAT);
  const branch = optionalText(row, 'branch', WHAT);
  const picture = optionalText(row, 'picture', WHAT);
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
    ...(picture === undefined ? {} : { picture }),
  };
}
