import { originOf, type SubjectOrigin } from '@variance-authority/report';
import type { D1Like, D1PreparedLike } from './bindings.js';

/**
 * Where a subject sits in the catalog, and the one statement that records it.
 *
 * A build and a baseline both name subjects, and both write the same row, so a
 * subject is listed once whichever of them told the deployment about it. The
 * row holds what was *stated*: an id is never read for a place, because
 * `story:shop-card--sale` does not say whether the title was `Shop/Card`.
 */

/** The parts of the catalog, in the order the page draws them. */
export const SECTIONS = ['story', 'route', 'file', 'none'] as const;

export type CatalogSection = (typeof SECTIONS)[number];

export interface CatalogPlace {
  readonly section: CatalogSection;
  /** The folders the subject is under, outermost first. */
  readonly path: readonly string[];
}

/**
 * Between two folders of a stored place. Lower than any character a title or a
 * file name holds, so rows sorted by the text are sorted as a tree: with `/`,
 * `Card list` would sort into the middle of `Card/…`.
 */
const WITHIN = '\u0001';

const parts = (text: string): readonly string[] => text.split('/').filter((part) => part !== '');

/** A story under its title, a route under its path, anything else under its file. */
export function placeOf(origin: SubjectOrigin | undefined): CatalogPlace {
  if (origin === undefined) return { section: 'none', path: [] };
  const { kind, address, title = '', file = '' } = origin;
  if (address !== undefined) return { section: 'route', path: parts(pathOf(address)) };
  if (kind === 'story' && title !== '') return { section: 'story', path: parts(title) };
  return { section: 'file', path: [...parts(file), ...parts(title)] };
}

/** An address's path, its fragment included: a hash router's pages differ only there. */
function pathOf(address: string): string {
  const { pathname, hash } = new URL(address, 'http://catalog.invalid');
  return `${pathname}${hash}`;
}

export function placeText({ section, path }: CatalogPlace): string {
  return [String(SECTIONS.indexOf(section)), ...path].join(WITHIN);
}

export function placeFrom(stored: string): CatalogPlace {
  const [section, ...path] = stored.split(WITHIN);
  return { section: SECTIONS[Number(section)] ?? 'none', path };
}

/** What one write says of one subject. */
export interface StatedSubject {
  readonly subject: string;
  readonly origin: SubjectOrigin;
  /** Absent when the write did not read the components, which is not *none*. */
  readonly components?: readonly string[] | undefined;
  readonly atMs: number;
}

/**
 * Adds the subject, or brings what is known of it up to date.
 *
 * A write that states no origin leaves the last one stated. An origin with a
 * kind is a run's, and outranks one without, which is a baseline key's: the run
 * that is accepted and then pushed is older than its own acceptance. Between
 * two of a sort the later one stands, so an old build pushed again moves nothing.
 */
export function knowSubject(db: D1Like, project: string, stated: StatedSubject): D1PreparedLike {
  const origin = originOf(stated.subject, stated.origin);
  const newer = `excluded.origin IS NOT NULL AND (
    subjects.origin IS NULL
    OR (excluded.origin ->> 'kind' IS NOT NULL) > (subjects.origin ->> 'kind' IS NOT NULL)
    OR ((excluded.origin ->> 'kind' IS NOT NULL) = (subjects.origin ->> 'kind' IS NOT NULL)
        AND excluded.origin_at_ms >= subjects.origin_at_ms))`;
  const read = `excluded.components IS NOT NULL AND (
    subjects.components IS NULL OR excluded.components_at_ms >= subjects.components_at_ms)`;
  return db
    .prepare(
      `INSERT INTO subjects
         (project, subject, place, origin, origin_at_ms, components, components_at_ms)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (project, subject) DO UPDATE SET
         place = CASE WHEN ${newer} THEN excluded.place ELSE subjects.place END,
         origin = CASE WHEN ${newer} THEN excluded.origin ELSE subjects.origin END,
         origin_at_ms = CASE WHEN ${newer} THEN excluded.origin_at_ms ELSE subjects.origin_at_ms END,
         components = CASE WHEN ${read} THEN excluded.components ELSE subjects.components END,
         components_at_ms = CASE WHEN ${read} THEN excluded.components_at_ms ELSE subjects.components_at_ms END`,
    )
    .bind(
      project,
      stated.subject,
      placeText(placeOf(origin)),
      origin === undefined ? null : JSON.stringify(origin),
      stated.atMs,
      stated.components === undefined ? null : JSON.stringify(stated.components),
      stated.atMs,
    );
}

/** Drops the subjects whose last build expired and which no baseline holds. */
export function forgetSubjects(db: D1Like, project: string): D1PreparedLike {
  return db.prepare(`DELETE FROM subjects WHERE project = ? AND NOT (${HELD})`).bind(project);
}

/** Whether a kept build or a baseline still has the subject of a `subjects` row. */
export const HELD = `
  EXISTS (SELECT 1 FROM build_subjects s WHERE s.project = subjects.project AND s.subject = subjects.subject)
  OR EXISTS (SELECT 1 FROM baselines b WHERE b.project = subjects.project AND b.subject = subjects.subject)`;
