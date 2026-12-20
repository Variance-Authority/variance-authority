import type { SweepExamination } from '@variance-authority/history';
import type { Slice } from './backend.js';
import { number, toSweepExamination } from './sqlite-rows.js';

/** Store subject outcomes once so history reads can seek directly by subject and time. */
export const sweepExaminations = {
  schema: [
    `CREATE TABLE sweep_examinations (
       project TEXT NOT NULL,
       run TEXT NOT NULL,
       profile TEXT NOT NULL,
       at TEXT NOT NULL,
       at_ms INTEGER NOT NULL,
       subject TEXT NOT NULL,
       unstable INTEGER NOT NULL CHECK (unstable IN (0, 1)),
       PRIMARY KEY (project, run, profile, at_ms, subject, unstable),
       FOREIGN KEY (project, run, profile) REFERENCES runs (project, run, profile)
     ) STRICT`,
    `CREATE INDEX sweep_examinations_subject_time ON sweep_examinations (subject, at_ms)`,
    `CREATE TRIGGER sweep_examinations_are_append_only BEFORE UPDATE ON sweep_examinations BEGIN
       SELECT RAISE(ABORT, 'sweep examinations are append-only');
     END`,
    `CREATE TRIGGER sweep_examinations_are_permanent BEFORE DELETE ON sweep_examinations BEGIN
       SELECT RAISE(ABORT, 'sweep examinations are append-only');
     END`,
  ],
  // A single statement writes any number of subjects with the same append identity.
  append: `INSERT INTO sweep_examinations (project, run, profile, at, at_ms, subject, unstable)
           SELECT ?, ?, ?, ?, ?, json_extract(member.value, '$[0]'), json_extract(member.value, '$[1]')
           FROM json_each(?) AS member WHERE true
           ON CONFLICT (project, run, profile, at_ms, subject, unstable) DO NOTHING`,
  // Keep the newest examination and both disagreement bounds for each retained run.
  // Materialize the indexed subject lookup so joining kept runs cannot rescan the project.
  read(filter: string, limit: string): string {
    return `WITH requested(cap) AS (VALUES (${limit})),
      applicable AS MATERIALIZED (
        SELECT rowid, project, run, profile, at, at_ms, unstable
          FROM sweep_examinations WHERE 1 = 1${filter}
      ), kept AS (
        SELECT project, run, COUNT(*) OVER () AS sweep_count
          FROM applicable
         GROUP BY project, run
         ORDER BY MAX(at_ms) DESC, project, run
         LIMIT (SELECT CASE WHEN cap = 0 THEN 1 ELSE cap END FROM requested)
      ), witnessed AS (
        SELECT applicable.*, kept.sweep_count,
          ROW_NUMBER() OVER (PARTITION BY project, run ORDER BY at_ms DESC, rowid DESC) AS newest,
          ROW_NUMBER() OVER (PARTITION BY project, run ORDER BY unstable DESC, at_ms ASC, rowid ASC) AS first_disagreement,
          ROW_NUMBER() OVER (PARTITION BY project, run ORDER BY unstable DESC, at_ms DESC, rowid DESC) AS last_disagreement
          FROM applicable JOIN kept USING (project, run)
      )
      SELECT * FROM witnessed
       WHERE newest = 1 OR (unstable = 1 AND (first_disagreement = 1 OR last_disagreement = 1))
       ORDER BY at_ms, rowid`;
  },
  slice(rows: readonly Record<string, unknown>[], limit: number | undefined): Slice<SweepExamination> {
    const total = rows[0] === undefined ? 0 : number(rows[0], 'sweep_count', 'the sweep slice');
    return {
      rows: limit === 0 ? [] : rows.map(toSweepExamination),
      omitted: limit === undefined || limit < 0 ? 0 : Math.max(0, total - limit),
    };
  },
} as const;
