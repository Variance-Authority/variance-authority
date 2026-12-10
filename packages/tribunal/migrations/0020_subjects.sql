-- Generated from packages/tribunal/src/schema.ts by tools/tribunal-migrations.mjs.
-- Do not edit. `migrations.test.ts` fails when this file and the array disagree.
-- Schema version 22.

CREATE TABLE subjects (
       project          TEXT NOT NULL,
       subject          TEXT NOT NULL,
       place            TEXT NOT NULL,
       origin           TEXT,
       origin_at_ms     INTEGER NOT NULL,
       components       TEXT,
       components_at_ms INTEGER NOT NULL,
       PRIMARY KEY (project, subject)
     ) STRICT;
CREATE INDEX subjects_by_place ON subjects (project, place, subject);
INSERT INTO subjects (project, subject, place, origin_at_ms, components_at_ms)
       SELECT project, subject, '3', 0, 0 FROM build_subjects
       UNION
       SELECT project, subject, '3', 0, 0 FROM baselines;
ALTER TABLE build_subjects ADD COLUMN at_ms INTEGER NOT NULL DEFAULT 0;
UPDATE build_subjects SET at_ms = coalesce((SELECT b.at_ms FROM builds b
        WHERE b.project = build_subjects.project AND b.build = build_subjects.build), 0);
CREATE INDEX build_subjects_by_subject ON build_subjects (project, subject, at_ms, build);
CREATE INDEX build_subjects_drawn ON build_subjects (project, subject, at_ms, build)
       WHERE after_key IS NOT NULL;
UPDATE schema_version SET version = 22;
