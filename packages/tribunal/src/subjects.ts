import { originOf, type SubjectOrigin } from '@variance-authority/report';
import type { D1Like, D1PreparedLike } from './bindings.js';
import { placeOf, placeText } from './catalog-place.js';

/** What one write says of one subject. A build and a baseline both write its one row. */
export interface StatedSubject {
  readonly subject: string;
  /** As it was sent: {@link originOf} reads it here. None leaves the last one stated. */
  readonly origin?: SubjectOrigin | undefined;
  /** Absent when the write did not read the components, which is not *none*. */
  readonly components?: readonly string[] | undefined;
  readonly atMs: number;
}

/**
 * Adds the subject, or brings what is known of it up to date. The later
 * statement stands, so an old build pushed again moves nothing.
 */
export function knowSubject(db: D1Like, project: string, stated: StatedSubject): D1PreparedLike {
  const { components } = stated;
  const origin = stated.origin === undefined ? undefined : originOf(stated.origin);
  const newer = (field: 'origin' | 'components'): string =>
    `excluded.${field} IS NOT NULL AND (
       subjects.${field} IS NULL OR excluded.${field}_at_ms >= subjects.${field}_at_ms)`;
  const later = (column: string, field: 'origin' | 'components'): string =>
    `${column} = CASE WHEN ${newer(field)} THEN excluded.${column} ELSE subjects.${column} END`;
  return db
    .prepare(
      `INSERT INTO subjects
         (project, subject, place, origin, origin_at_ms, components, components_at_ms, expired_build)
       VALUES (?, ?, ?, ?, ?, ?, ?, '')
       ON CONFLICT (project, subject) DO UPDATE SET
         ${later('place', 'origin')},
         ${later('origin', 'origin')},
         ${later('origin_at_ms', 'origin')},
         ${later('components', 'components')},
         ${later('components_at_ms', 'components')}`,
    )
    .bind(
      project,
      stated.subject,
      placeText(placeOf(origin)),
      origin === undefined ? null : JSON.stringify(origin),
      stated.atMs,
      components === undefined ? null : JSON.stringify(components),
      stated.atMs,
    );
}

/** Records, before a build is removed, that its pictures go with it. */
export function expirePictures(db: D1Like, project: string, build: string): D1PreparedLike {
  return db
    .prepare(
      `UPDATE subjects SET expired_build = ?2
        WHERE project = ?1 AND subject IN (
          SELECT subject FROM build_subjects WHERE project = ?1 AND build = ?2 AND after_key IS NOT NULL)`,
    )
    .bind(project, build);
}

/** Drops the subjects whose last build expired and which no baseline holds. */
export function forgetSubjects(db: D1Like, project: string): D1PreparedLike {
  return db.prepare(`DELETE FROM subjects WHERE project = ? AND NOT (${HELD})`).bind(project);
}

/** Whether a kept build or a baseline still has the subject of a `subjects` row. */
export const HELD = `
  EXISTS (SELECT 1 FROM build_subjects s WHERE s.project = subjects.project AND s.subject = subjects.subject)
  OR EXISTS (SELECT 1 FROM baselines b WHERE b.project = subjects.project AND b.subject = subjects.subject)`;

/** SQL: whether a kept build or a baseline of this subject holds this picture. Each argument is SQL too. */
export const pictureHeld = (project: string, subject: string, picture: string): string => `(
     EXISTS (SELECT 1 FROM build_subjects h WHERE h.after_key = ${picture} AND h.project = ${project} AND h.subject = ${subject})
  OR EXISTS (SELECT 1 FROM build_subjects h WHERE h.before_key = ${picture} AND h.project = ${project} AND h.subject = ${subject})
  OR EXISTS (SELECT 1 FROM baselines h WHERE h.object_key = ${picture} AND h.project = ${project} AND h.subject = ${subject}))`;

/** SQL: the newest kept build that has this subject and meets `also`, the `preferred` one first. Each argument is SQL too. */
export const newestBuild = (project: string, subject: string, also = '', preferred?: string): string => `(
  SELECT s.build FROM build_subjects s
   WHERE s.project = ${project} AND s.subject = ${subject} ${also}
   ORDER BY ${preferred === undefined ? '' : `s.build = ${preferred} DESC, `}s.at_ms DESC, s.build DESC LIMIT 1)`;

/** {@link newestBuild}, of those that keep this picture on either side. */
export const newestBuildWith = (project: string, subject: string, picture: string, preferred?: string): string =>
  newestBuild(project, subject, `AND (s.after_key = ${picture} OR s.before_key = ${picture})`, preferred);
