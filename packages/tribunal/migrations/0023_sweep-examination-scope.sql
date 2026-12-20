-- Generated from packages/tribunal/src/schema.ts by tools/tribunal-migrations.mjs.
-- Do not edit. `migrations.test.ts` fails when this file and the array disagree.
-- Schema version 25.

CREATE TABLE sweep_examinations (
       project TEXT NOT NULL,
       run TEXT NOT NULL,
       profile TEXT NOT NULL,
       at TEXT NOT NULL,
       at_ms INTEGER NOT NULL,
       subject TEXT NOT NULL,
       unstable INTEGER NOT NULL CHECK (unstable IN (0, 1)),
       PRIMARY KEY (project, run, profile, at_ms, subject, unstable),
       FOREIGN KEY (project, run, profile) REFERENCES runs (project, run, profile)
     ) STRICT;
CREATE INDEX sweep_examinations_subject_time ON sweep_examinations (subject, at_ms);
CREATE TRIGGER sweep_examinations_are_append_only BEFORE UPDATE ON sweep_examinations BEGIN
       SELECT RAISE(ABORT, 'sweep examinations are append-only');
     END;
CREATE TRIGGER sweep_examinations_are_permanent BEFORE DELETE ON sweep_examinations BEGIN
       SELECT RAISE(ABORT, 'sweep examinations are append-only');
     END;
UPDATE schema_version SET version = 25;
