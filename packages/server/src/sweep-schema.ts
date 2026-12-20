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
} as const;
