-- Generated from packages/tribunal/src/schema.ts by tools/tribunal-migrations.mjs.
-- Do not edit. `migrations.test.ts` fails when this file and the array disagree.
-- Schema version 24.

ALTER TABLE subjects ADD COLUMN expired_build TEXT;
UPDATE schema_version SET version = 24;
