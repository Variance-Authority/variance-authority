import { sweepExaminations } from '@variance-authority/server';

/**
 * The steps from 16 -> 17 onwards, under the rules of
 * [`migration-steps.ts`](./migration-steps.js): additive, in order, each ending
 * with its own version. A file of its own only because one file holds 500 lines;
 * `MIGRATIONS` spreads this list onto the end of its own, so nothing reads it
 * apart from that.
 */
export const LATER_MIGRATIONS: readonly (readonly string[])[] = [
  // 16 -> 17: one object per picture, and a ledger that can find the ones
  // nothing points at.
  //
  // Every key this package wrote used to be derived from where the bytes came
  // from rather than from what they are: a baseline under its identity digest, a
  // cache entry under its document digest, a build image under the build id. Two
  // byte-identical PNGs therefore always landed at two keys, by construction —
  // S subjects over B builds of an unchanged suite is S x (B + 1) objects
  // holding S distinct pictures, and approving copied an image the bucket
  // already had.
  //
  // Content keys collapse that, and take away the safety that made the old
  // sweep simple: when a build's `before` had its own key, deleting it could not
  // possibly touch the baseline it was a copy of. Now it is the same object, so
  // an object may only be deleted once nothing refers to it. This table is what
  // makes that question answerable — R2 has no listing here, deliberately, so an
  // object no row names is otherwise unreachable forever, which is exactly what
  // `store.ts` promised the sweep would collect and the sweep could not.
  //
  // `at_ms` is a grace window rather than an age: it is refreshed every time a
  // write finds the bytes already stored, so what falls out of the window is an
  // object nothing has referred to for the whole retention period.
  [
    `CREATE TABLE objects (
       project    TEXT NOT NULL,
       object_key TEXT NOT NULL,
       size       INTEGER NOT NULL,
       at_ms      INTEGER NOT NULL,
       PRIMARY KEY (project, object_key)
     ) STRICT`,
    `CREATE INDEX objects_idle ON objects (project, at_ms)`,
    // The sweep asks the referencing tables whether a key is still spoken for,
    // once per candidate object. Without these that is three table scans per
    // object over the whole history of the project.
    `CREATE INDEX baselines_object ON baselines (object_key)`,
    `CREATE INDEX render_cache_object ON render_cache (object_key)`,
    `CREATE INDEX build_subjects_after ON build_subjects (after_key)`,
    `CREATE INDEX build_subjects_before ON build_subjects (before_key)`,
    `CREATE INDEX build_subjects_diff ON build_subjects (diff_key)`,
    `UPDATE schema_version SET version = 17`,
  ],

  // 17 -> 18: a baseline for a subject that occupies no pixels.
  //
  // `width`, `height` and `object_key` were `NOT NULL` because every subject was
  // assumed to have been photographed, and a subject that could not be
  // photographed was refused at the renderer. Material UI's unit tier is 1109
  // subjects out of 4371 that occupy nothing -- `describeConformance` mounts each
  // component with no children, so `<AlertTitle />` is an empty div with margins.
  // Each of those still has a document, rules, component hashes and an
  // accessibility tree, all of which compare; refusing them reported a quarter of
  // the tier as unobserved over the one axis nobody was asking about.
  //
  // The three move together, and `store.ts` reads the dimensions to decide
  // whether to fetch an object: a row with dimensions and no key, or a key and no
  // dimensions, is damage and is refused rather than half-believed.
  //
  // SQLite cannot relax `NOT NULL` in place, so this is the twelve-step table
  // rebuild. `STRICT` and the primary keys are copied verbatim from `INITIAL` --
  // the only difference is the three columns -- and the indexes are recreated
  // because dropping a table drops its indexes with it.
  [
    `CREATE TABLE baselines_new (
       project         TEXT NOT NULL,
       identity_digest TEXT NOT NULL,
       subject         TEXT NOT NULL,
       label           TEXT NOT NULL,
       identity        TEXT NOT NULL,
       document_digest TEXT NOT NULL,
       width           INTEGER,
       height          INTEGER,
       missing_fonts   TEXT NOT NULL,
       accessibility   TEXT,
       components      TEXT,
       finding_marks   TEXT,
       object_key      TEXT,
       at              TEXT NOT NULL,
       at_ms           INTEGER NOT NULL,
       PRIMARY KEY (project, identity_digest, subject, label)
     ) STRICT`,
    `INSERT INTO baselines_new
       SELECT project, identity_digest, subject, label, identity, document_digest,
              width, height, missing_fonts, accessibility, components, finding_marks,
              object_key, at, at_ms
         FROM baselines`,
    `DROP TABLE baselines`,
    `ALTER TABLE baselines_new RENAME TO baselines`,
    `CREATE INDEX baselines_across_identities ON baselines (project, subject, label, at_ms DESC)`,
    `CREATE INDEX baselines_object ON baselines (object_key)`,

    `CREATE TABLE render_cache_new (
       project         TEXT NOT NULL,
       identity_digest TEXT NOT NULL,
       document_digest TEXT NOT NULL,
       identity        TEXT NOT NULL,
       width           INTEGER,
       height          INTEGER,
       missing_fonts   TEXT NOT NULL,
       object_key      TEXT,
       at_ms           INTEGER NOT NULL,
       PRIMARY KEY (project, identity_digest, document_digest)
     ) STRICT`,
    `INSERT INTO render_cache_new
       SELECT project, identity_digest, document_digest, identity, width, height,
              missing_fonts, object_key, at_ms
         FROM render_cache`,
    `DROP TABLE render_cache`,
    `ALTER TABLE render_cache_new RENAME TO render_cache`,
    `CREATE INDEX render_cache_object ON render_cache (object_key)`,
    `UPDATE schema_version SET version = 18`,
  ],

  // 18 -> 19: what a reviewer suspects, apart from whether the baseline moves.
  //
  // A decision answers one question -- do these pixels become the baseline -- and
  // a reviewer often has a second one the decision cannot hold: "this looks
  // wrong, and I do not know why yet". Written as a rejection it blocks a change
  // that may be fine; written as a note on an approval it disappears the moment
  // the baseline moves. So a concern is its own record, anchored to the subject
  // rather than to the build it was raised in, because the next build of that
  // subject is where somebody checks whether it still holds.
  //
  // Two tables for the reason `decisions` is append-only: the concern is what was
  // suspected and where, and never changes; its state is the trail of who moved
  // it, and the latest row is the answer. Neither is swept -- a concern outlives
  // the build that raised it exactly as a changelog entry does.
  [
    `CREATE TABLE concerns (
       id         INTEGER PRIMARY KEY AUTOINCREMENT,
       project    TEXT NOT NULL,
       build      TEXT NOT NULL,
       subject    TEXT NOT NULL,
       title      TEXT NOT NULL,
       -- A rectangle on the build's after image, as JSON, or NULL for the whole
       -- render. NULL is not an empty rectangle.
       region     TEXT,
       evidence   TEXT NOT NULL,
       raised_by  TEXT NOT NULL,
       at         TEXT NOT NULL,
       at_ms      INTEGER NOT NULL
     ) STRICT`,
    `CREATE INDEX concerns_by_subject ON concerns (project, subject, id)`,
    `CREATE TABLE concern_events (
       seq        INTEGER PRIMARY KEY AUTOINCREMENT,
       project    TEXT NOT NULL,
       concern    INTEGER NOT NULL REFERENCES concerns (id),
       state      TEXT NOT NULL CHECK (state IN ('open', 'investigating', 'resolved')),
       note       TEXT,
       hypothesis TEXT,
       moved_by   TEXT NOT NULL,
       at         TEXT NOT NULL,
       at_ms      INTEGER NOT NULL
     ) STRICT`,
    `CREATE INDEX concern_events_by_concern ON concern_events (project, concern, seq)`,
    `CREATE TRIGGER concerns_are_append_only BEFORE UPDATE ON concerns BEGIN
       SELECT RAISE(ABORT, 'concerns are append-only: a rewritten concern changes what a reviewer suspected after they said it, and a state change is a concern_events row');
     END`,
    `CREATE TRIGGER concerns_are_permanent BEFORE DELETE ON concerns BEGIN
       SELECT RAISE(ABORT, 'concerns are append-only: a deleted concern is a suspicion nobody can ever be told was resolved');
     END`,
    `CREATE TRIGGER concern_events_are_append_only BEFORE UPDATE ON concern_events BEGIN
       SELECT RAISE(ABORT, 'concern events are append-only: a rewritten step changes who resolved a concern after they resolved it');
     END`,
    `CREATE TRIGGER concern_events_are_permanent BEFORE DELETE ON concern_events BEGIN
       SELECT RAISE(ABORT, 'concern events are append-only: a deleted step reopens a resolved concern with nothing saying who did');
     END`,
    `UPDATE schema_version SET version = 19`,
  ],
  // 19 → 20: the axis a named variation steps along.
  [
    // JSON `{axis, position, from, to}`, the report's `step` as written. One
    // column rather than four because the four are one claim — a coordinate — and
    // a row with an axis and no values would be a coordinate nobody could place.
    //
    // Null is *no name format read this pair*: a declared pair, a prefix pair,
    // or a build pushed before the field existed. The page draws those as pairs
    // and never on a grid, which is what absent is for.
    `ALTER TABLE build_variations ADD COLUMN step TEXT`,
    `UPDATE schema_version SET version = 20`,
  ],
  // 20 → 21: the snapshot a baseline was painted from.
  [
    // A changed region is joined against each node's box in this render and in
    // the baseline's, paired by the differ's matcher, so the half of an edit
    // that lies where an element left is not attributed to the row around it.
    // The hashes carry no boxes the matcher can pair, so the tree itself is
    // kept: gzipped JSON in base64, as the sidecar carries it. Text, not JSON,
    // because nothing on this side reads inside it.
    //
    // Null is *not recorded*: a baseline promoted before this column, or a push
    // from a CLI that did not pack one. A later run joins against its own boxes
    // there, and its reason says so.
    `ALTER TABLE build_subjects ADD COLUMN candidate_snapshot TEXT`,
    `ALTER TABLE baselines ADD COLUMN snapshot TEXT`,
    `UPDATE schema_version SET version = 21`,
  ],
  // 21 → 22: every subject the project has, and where it comes from.
  [
    // Written by a build and a baseline alike, so the catalog reads one index and
    // not the union of every build. A null `origin` is *nobody stated one*, and a
    // null `components` is *not read*. `catalog-place.ts` spells `place`.
    `CREATE TABLE subjects (
       project          TEXT NOT NULL,
       subject          TEXT NOT NULL,
       place            TEXT NOT NULL,
       origin           TEXT,
       origin_at_ms     INTEGER NOT NULL,
       components       TEXT,
       components_at_ms INTEGER NOT NULL,
       PRIMARY KEY (project, subject)
     ) STRICT`,
    `CREATE INDEX subjects_by_place ON subjects (project, place, subject)`,
    // No stored row holds a title or a file, so each starts in section 3, no known origin.
    `INSERT INTO subjects (project, subject, place, origin_at_ms, components_at_ms)
       SELECT project, subject, '3', 0, 0 FROM build_subjects
       UNION
       SELECT project, subject, '3', 0, 0 FROM baselines`,
    // The build's time on its rows, so the latest build of a subject, and the
    // latest that kept its picture, are each one seek however many are kept.
    `ALTER TABLE build_subjects ADD COLUMN at_ms INTEGER NOT NULL DEFAULT 0`,
    `UPDATE build_subjects SET at_ms = coalesce((SELECT b.at_ms FROM builds b
        WHERE b.project = build_subjects.project AND b.build = build_subjects.build), 0)`,
    `CREATE INDEX build_subjects_by_subject ON build_subjects (project, subject, at_ms, build)`,
    `CREATE INDEX build_subjects_drawn ON build_subjects (project, subject, at_ms, build)
       WHERE after_key IS NOT NULL`,
    `UPDATE schema_version SET version = 22`,
  ],
  // 22 → 23: the picture a concern was raised on, and a remark that asks for nothing.
  [
    // SQLite widens neither a NOT NULL nor a CHECK in place, so both tables are
    // written again. The events go first, because they reference the concerns.
    //
    // The commit, branch and picture are copied onto the row, because the build
    // that holds them is swept and the concern is not. Null is *not recorded*: a
    // baseline has no build, and an older concern was raised without them.
    `CREATE TABLE concerns_new (
       id         INTEGER PRIMARY KEY AUTOINCREMENT,
       project    TEXT NOT NULL,
       build      TEXT,
       "commit"   TEXT,
       branch     TEXT,
       side       TEXT CHECK (side IN ('before', 'after', 'baseline')),
       picture    TEXT,
       subject    TEXT NOT NULL,
       title      TEXT NOT NULL,
       -- A rectangle on the picture, as JSON, or NULL for the whole render.
       region     TEXT,
       evidence   TEXT NOT NULL,
       raised_by  TEXT NOT NULL,
       at         TEXT NOT NULL,
       at_ms      INTEGER NOT NULL,
       CHECK ((side IS NULL) = (picture IS NULL))
     ) STRICT`,
    `CREATE TABLE concern_events_new (
       seq        INTEGER PRIMARY KEY AUTOINCREMENT,
       project    TEXT NOT NULL,
       concern    INTEGER NOT NULL REFERENCES concerns_new (id),
       state      TEXT NOT NULL CHECK (state IN ('open', 'investigating', 'resolved', 'noted')),
       note       TEXT,
       hypothesis TEXT,
       moved_by   TEXT NOT NULL,
       at         TEXT NOT NULL,
       at_ms      INTEGER NOT NULL
     ) STRICT`,
    `INSERT INTO concerns_new (id, project, build, subject, title, region, evidence, raised_by, at, at_ms)
       SELECT id, project, build, subject, title, region, evidence, raised_by, at, at_ms FROM concerns`,
    `INSERT INTO concern_events_new (seq, project, concern, state, note, hypothesis, moved_by, at, at_ms)
       SELECT seq, project, concern, state, note, hypothesis, moved_by, at, at_ms FROM concern_events`,
    `DROP TABLE concern_events`,
    `DROP TABLE concerns`,
    `ALTER TABLE concerns_new RENAME TO concerns`,
    `ALTER TABLE concern_events_new RENAME TO concern_events`,
    `CREATE INDEX concerns_by_subject ON concerns (project, subject, id)`,
    `CREATE INDEX concern_events_by_concern ON concern_events (project, concern, seq)`,
    `CREATE TRIGGER concerns_are_append_only BEFORE UPDATE ON concerns BEGIN
       SELECT RAISE(ABORT, 'concerns are append-only: a rewritten concern changes what a reviewer suspected after they said it, and a state change is a concern_events row');
     END`,
    `CREATE TRIGGER concerns_are_permanent BEFORE DELETE ON concerns BEGIN
       SELECT RAISE(ABORT, 'concerns are append-only: a deleted concern is a suspicion nobody can ever be told was resolved');
     END`,
    `CREATE TRIGGER concern_events_are_append_only BEFORE UPDATE ON concern_events BEGIN
       SELECT RAISE(ABORT, 'concern events are append-only: a rewritten step changes who resolved a concern after they resolved it');
     END`,
    `CREATE TRIGGER concern_events_are_permanent BEFORE DELETE ON concern_events BEGIN
       SELECT RAISE(ABORT, 'concern events are append-only: a deleted step reopens a resolved concern with nothing saying who did');
     END`,
    `UPDATE schema_version SET version = 23`,
  ],
  // 23 → 24: which removed build last had a picture of a subject.
  [
    // The sweep writes it, because nothing else is left to say so. NULL is *not
    // recorded*, for a subject stored before this step. Empty is *none
    // removed since the subject was stored*.
    `ALTER TABLE subjects ADD COLUMN expired_build TEXT`,
    `UPDATE schema_version SET version = 24`,
  ],
  // 24 → 25: a run can sweep only part of the subject inventory.
  [
    ...sweepExaminations.schema,
    `UPDATE schema_version SET version = 25`,
  ],
  // 25 → 26: where a build came from.
  [
    // JSON, as the push sent it. NULL is *the push did not say*, which every
    // build before this step did not.
    `ALTER TABLE builds ADD COLUMN source TEXT`,
    `UPDATE schema_version SET version = 26`,
  ],
];
