import type { Instability, RunRecord, SweepExamination } from '@variance-authority/history';
import type { FlakinessEvidence } from './backend.js';
import { historyPage } from './history-page.js';
import { sweepExaminations } from './sweep-schema.js';
import { number, toInstability, toRunRecord, toSweepExamination } from './sqlite-rows.js';

type Row = Record<string, unknown>;

/** The three evidence slices and their counts belong to the same SQL statement. */
export const historySnapshot = {
  sql(runFilter: string, subjectFilter: string, limit: string): string {
    return `WITH snapshot_limit(cap) AS (VALUES (${limit})),
      matching_runs AS (${historyPage.matching('runs', runFilter, 'rowid, *')}),
      matching_instabilities AS (${historyPage.matching('instabilities', subjectFilter, 'rowid, *')}),
      selected_runs AS (
        ${historyPage.rows('matching_runs', '', '(SELECT cap FROM snapshot_limit)')}
      ), selected_instabilities AS (
        ${historyPage.rows('matching_instabilities', '', '(SELECT cap FROM snapshot_limit)')}
      ), examinations AS (
        ${sweepExaminations.read(subjectFilter, '(SELECT cap FROM snapshot_limit)')}
      )
      SELECT 'counts' AS kind, NULL AS project, NULL AS run, NULL AS profile, NULL AS at, NULL AS "commit",
        NULL AS swept, NULL AS subject, NULL AS component, NULL AS band, NULL AS absorbed_by,
        NULL AS unstable, NULL AS at_ms, NULL AS position,
        CASE WHEN cap >= 0 THEN MAX(0, (${historyPage.count('matching_runs', '')}) - cap) ELSE 0 END AS omitted_runs,
        CASE WHEN cap >= 0 THEN MAX(0, (${historyPage.count('matching_instabilities', '')}) - cap) ELSE 0 END AS omitted_occurrences,
        CASE WHEN cap >= 0 THEN MAX(0, COALESCE((SELECT sweep_count FROM examinations LIMIT 1), 0) - cap)
          ELSE 0 END AS omitted_examinations
        FROM snapshot_limit
      UNION ALL
      SELECT 'run', project, run, profile, at, "commit", swept,
        NULL, NULL, NULL, NULL, NULL, at_ms, rowid, NULL, NULL, NULL FROM selected_runs
      UNION ALL
      SELECT 'occurrence', project, run, profile, at, "commit", NULL,
        subject, component, band, absorbed_by, NULL, at_ms, rowid, NULL, NULL, NULL FROM selected_instabilities
      UNION ALL
      SELECT 'examination', project, run, profile, at, NULL, NULL,
        NULL, NULL, NULL, NULL, unstable, at_ms, rowid, NULL, NULL, NULL FROM examinations
        WHERE (SELECT cap FROM snapshot_limit) <> 0
      ORDER BY kind, at_ms, position`;
  },

  from([counts, ...rows]: readonly Row[]): FlakinessEvidence {
    const runs: RunRecord[] = [];
    const occurrences: Instability[] = [];
    const examinations: SweepExamination[] = [];
    for (const row of rows) {
      switch (row['kind']) {
        case 'run': runs.push(toRunRecord(row)); break;
        case 'occurrence': occurrences.push(toInstability(row)); break;
        case 'examination': examinations.push(toSweepExamination(row)); break;
      }
    }

    const readCount = (column: string) => number(counts ?? {}, column, 'the flakiness snapshot');
    return {
      runs: { rows: runs, omitted: readCount('omitted_runs') },
      occurrences: { rows: occurrences, omitted: readCount('omitted_occurrences') },
      examinations: { rows: examinations, omitted: readCount('omitted_examinations') },
    };
  },
};
