-- Generated from packages/tribunal/src/schema.ts by tools/tribunal-migrations.mjs.
-- Do not edit. `migrations.test.ts` fails when this file and the array disagree.
-- Schema version 25.

CREATE TABLE sweep_examinations (
     project TEXT NOT NULL,
     run TEXT NOT NULL,
     profile TEXT NOT NULL,
     at TEXT NOT NULL,
     at_ms INTEGER NOT NULL,
     scope TEXT NOT NULL,
     PRIMARY KEY (project, run, profile, at_ms, scope),
     FOREIGN KEY (project, run, profile) REFERENCES runs (project, run, profile)
   ) STRICT;
CREATE INDEX sweep_examinations_window ON sweep_examinations (project, at_ms);
CREATE TRIGGER sweep_examinations_are_append_only BEFORE UPDATE ON sweep_examinations BEGIN
     SELECT RAISE(ABORT, 'sweep examinations are append-only');
   END;
CREATE TRIGGER sweep_examinations_are_permanent BEFORE DELETE ON sweep_examinations BEGIN
     SELECT RAISE(ABORT, 'sweep examinations are append-only');
   END;
CREATE VIEW sweep_examination_rows AS
     SELECT examined.rowid AS rowid, examined.project, examined.run, examined.profile,
            examined.at, examined.at_ms, json_extract(member.value, '$[0]') AS subject,
            json_extract(member.value, '$[1]') AS unstable
       FROM sweep_examinations AS examined, json_each(examined.scope) AS member;
UPDATE schema_version SET version = 25;
