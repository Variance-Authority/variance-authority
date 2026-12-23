/**
 * `variance select` — the skip list, for a runner that is not this one.
 *
 * Every other use of the execution journal in this tool is inside a run it also
 * drives: `variance run --since` asks which subjects the diff reached and then
 * paints the rest itself. That is one process holding both halves of the
 * answer, and it leaves the journal unreachable from exactly the place most
 * repositories keep their tests — a plain `vitest`, a `jest`, a CI shell script
 * that this tool never enters. This command is that half on its own: a diff
 * goes in, and what comes out is a list of test files the recorded journal
 * proves the diff did not reach.
 *
 * ## It emits what to skip, never what to run
 *
 * The journal is an incomplete record on purpose. It speaks for the tests it
 * recorded whole and for no others, so a test it has never seen — added this
 * morning, skipped last time, run on another machine — is absent from every
 * list it produces. A *run list* built from `entered` would therefore drop that
 * test silently, and the failure has a shape that hides it: the run is green,
 * faster than yesterday, and nobody counts the suite.
 *
 * A skip list cannot fail that way. Whatever the journal has never heard of is
 * not in it, so the foreign runner keeps it. `entered` coming back empty means
 * *the diff reached nobody the journal recorded*, and it produces the largest
 * honest skip list rather than the instruction to run nothing — the two
 * readings of the same empty list that
 * [`journey.ts`](./journey.ts) exists to hold apart, met here in the one place
 * where confusing them would be a suite that stopped running with no error.
 *
 * ## The four ways it declines to narrow, each said out loud
 *
 * Skipping nothing is the gate's answer (`--local` falls to importers instead,
 * `select-local.ts`), and also what a broken invocation looks like. So each is
 * a sentence on stderr rather than an empty stdout an operator interprets:
 *
 * - **No journal.** The ordinary state of a repository whose suite has never
 *   been recorded. Nothing is skipped, and the path a recording would be at is
 *   named, because that is the only way to learn the feature is there.
 * - **No diff.** Not a checkout, no such ref, a shallow clone. Refusing to
 *   narrow is the only safe reading: an empty diff and an unobtainable one look
 *   identical, and one of them means *skip everything*.
 * - **No install to compare.** The lockfile is missing at the diff's base, or
 *   this cannot read it. Any package may have moved, and a bump shows in no
 *   line a test covered, so every test that imports one would be skipped.
 * - **Nothing recorded whole.** A journal exists and holds no complete
 *   observation of any test, or every one started a Node program nothing
 *   follows, so no absence in it is evidence.
 *
 * Each of the four is a reading that could not be made. A reading that was
 * made and found nothing is an answer, and it is given.
 *
 * ## An unread path is named, and keeps nothing in the run
 *
 * `unread` is a changed path the journal, the declared preconditions and the
 * file graph all say nothing about. The ways a real module could land there
 * are closed where they arise rather than here: a module the recorder loaded
 * and could not instrument is declared a precondition of every test that loaded
 * it, and a module with no row is answered by the nearest measured files that
 * import it. What is left is a file the suite does not import: prose, a
 * workflow, or a fixture read with `fs`, whose fix is a `/// <depends>` in the
 * module that reads it. A test that started a Node program is kept whatever the
 * path, until a declaration names the program (`startedNotes`).
 *
 * Widening on it would put the cost on the wrong commit. Every change that
 * touches a README would run the whole suite, which empties the skip list on
 * exactly the commits where it is longest, and it would still say nothing about
 * the fixture a test reads undeclared. So the paths are named on stderr and in
 * `json`'s `unread`, and the answer is the one the journal gave.
 *
 * ## Stale is already handled, and is reported anyway
 *
 * A module whose recorded text disagrees with the text at the snapshot's own
 * commit has had every one of its regions charged, so its tests are already in
 * `entered` and the skip list is already safe. It is printed because it is a
 * fact about the *recording* — a suite recorded over a dirty tree — and it is
 * fixed by recording once on a clean one rather than by anything an operator
 * could type here.
 */

import { resolve } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { readingLines, type FileReading } from '@variance-authority/sense/change';
import type { ExecutionNarrowing, SelectionCause, TestDistance } from '@variance-authority/sense/narrowing';
import { jsonOf } from './select-json.js';
import { many } from './prose-counts.js';
import { declinedNotes, ignoredNotes, recordingNotes, startedNotes, unreadNotes } from './select-notes.js';
import type { LocalAnswer } from './select-local.js';
import type { SelectInstall } from './select-beyond.js';
import type { LeftToMainline } from './select-markdown.js';
import type { RecordSource } from './suite-base.js';

/** How the answer is written for whoever is about to run the tests. */
export type SelectFormat = 'plain' | 'json' | 'vitest' | 'jest';

/**
 * What the journal answered, or why it did not.
 *
 * Five states rather than an optional reading, because *no snapshot*, *no
 * diff*, *no install to compare*, *a diff that moved what the suite rests on*
 * and *a snapshot that answered* are five different claims and only the last
 * is about the tests. Collapsing the first four into an empty narrowing would
 * make a broken `git` print the same thing as a clean recording.
 */
export type SelectGround =
  | {
      readonly kind: 'read';
      readonly narrowing: ExecutionNarrowing;
      /** How far the change travelled to each test it selected; asked only for a leg. */
      readonly distances?: readonly TestDistance[];
      /**
       * The tests that last ran before the journal's commit, when that commit
       * is HEAD: no run that landed at HEAD ran them.
       * Asked only for a leg that starts past 0 hops.
       */
      readonly unrunAtHead?: readonly string[];
      /**
       * Why the graph the distances were measured on is not the checkout's:
       * the source index could not be brought up to it. Asked only for a leg,
       * which then cuts nothing by hops.
       */
      readonly stale?: string;
      /** The test files left to the mainline, which `narrowing.entered` no longer holds (`select-markdown.ts`). */
      readonly mainline?: LeftToMainline;
    }
  | { readonly kind: 'no-journal' }
  | { readonly kind: 'no-coverage' }
  | {
      readonly kind: 'no-diff';
      readonly from: string;
      /** What git said when it could not write the working state as the tree every diff is read to, so no diff was asked. */
      readonly unwritten?: string;
    }
  | { readonly kind: 'no-install'; readonly whole: string }
  | {
      readonly kind: 'before';
      readonly whole: string;
      /** The changed files inside the suite's `before` closure, which put the whole suite in the run. */
      readonly rests: readonly string[];
    };

/**
 * A readable budget prices direct edits since the journal. Without a whole
 * observation, the local fallback must account for every stand and install.
 */
export function withEdits(input: SelectInput, moved: readonly string[], journal: readonly string[] = moved): SelectInput {
  const { ground } = input;
  const edited = ground.kind === 'read' && ground.narrowing.whole.length > 0 ? journal : moved;
  return { ...input, edited };
}

export interface SelectInput {
  /** Where the journal is, or would have been. Named in every outcome. */
  readonly at: string;
  readonly source?: RecordSource;
  /** The commit the journal's line ranges are coordinates in, when it named one. */
  readonly commit?: string;
  /**
   * The change was handed in by the caller, who vouches that it is in the
   * journal's coordinates. A journey file names no commit and needs none: it is
   * read against whatever diff it is given, a synthetic one included.
   */
  readonly given?: boolean;
  /**
   * Where the tests that did not run at the journal's commit last ran, and
   * what that reading could not tell, from the runs recorded beside the
   * journal. Said after whose record it was, in every outcome.
   */
  readonly standing?: readonly string[];
  /** What the declared `before` could not cover, or that none is declared. Said after `standing`. */
  readonly resting?: readonly string[];
  /** What the install changed whole, when it changed a file. Said after `resting`. */
  readonly install?: SelectInstall;
  /** Journal edits including empty additions, or all moved paths for a before change, preserved for shards. */
  readonly edited?: readonly string[];
  /** Importers selected by the local planner when the record could not narrow. */
  readonly fell?: LocalAnswer;
  readonly ground: SelectGround;
}

export interface TestSelection {
  /** Which reading was made, or which could not be: the ground's own kind. */
  readonly ground: SelectGround['kind'];

  /**
   * Test files the journal proves this diff did not reach.
   *
   * A skip list. Empty means *skip nothing*, never *run nothing*, and
   * {@link TestSelection.widened} says which of the four reasons it was.
   */
  readonly skip: readonly string[];

  /**
   * Why the journal ruled nothing out, when it did not.
   *
   * Present is a statement about the *journal* or the *diff*, not about the
   * tests. A diff that reached everybody and a journal that could not be asked
   * produce the same empty list, and an operator reading a runner's own output
   * has no other way to tell them apart.
   */
  readonly widened?: string;

  /** One sentence for the operator, whichever way it went. */
  readonly because: string;

  /** The changed files that moved what the suite rests on; present exactly when `ground` is `before`. */
  readonly rests?: readonly string[];

  /**
   * Why each test the change reached was selected, as the narrowing named it.
   * Present when the record narrowed and its reading names why.
   */
  readonly causes?: readonly SelectionCause[];

  /** Recorded tests whose observation was not whole, so absence is no evidence and they run. */
  readonly incomplete?: readonly string[];

  /** Of `incomplete`, the tests kept for a Node program they started that no declaration names, or that nobody watched for. */
  readonly unfollowed?: ExecutionNarrowing['unfollowed'];

  /** Facts about the recording itself that survive the answer. */
  readonly notes: readonly string[];

  /** Carried so the machine-readable form can name the journal it read. */
  readonly at: string;
  readonly commit?: string;
  readonly source?: RecordSource;
  /** Counts rather than lists: `whole` is the whole suite, and nobody reads it. */
  readonly recorded?: { readonly whole: number; readonly entered: number };
  readonly unread: readonly string[];
  /** What the install changed whole; absent when it changed nothing. */
  readonly install?: SelectInstall;
  /**
   * The changed files the record did not measure, in a suite that declines
   * relations, so the graph was never asked about them. Absent when the suite
   * asks it.
   */
  readonly declined?: readonly string[];
  /** The changed files the suite's `ignore` matched. Absent when the suite ignores nothing. */
  readonly ignored?: readonly string[];
  readonly stale: readonly string[];
  /**
   * What the reader made of each changed file, or why no reader was asked of
   * it. Absent when no diff was read against the journal, which is not the
   * same as a diff that changed nothing.
   */
  readonly readings?: readonly FileReading[];
  /** The hops `--at-distance` asked for; `to` is absent for an open leg. Absent when no leg was asked. */
  readonly leg?: { readonly from: number; readonly to?: number };
  /** The selected test files this leg skipped and another leg runs. Present exactly when `leg` is. */
  readonly left?: readonly string[];
  /**
   * The only test files this leg runs, present when it is a later wave of one
   * shard (`Leg.partition`): those the record placed in its range; or under
   * `--local`, every file a changed file reaches, of which the runner runs
   * those it discovers. Absent, every file not in `skip`
   * runs, a file the record never saw included.
   */
  readonly only?: readonly string[];
  /** How far the change travelled to each test it entered. Present when a leg cut a narrowed selection. */
  readonly distances?: readonly TestDistance[];
  /** The test files the run landed at HEAD left unrun: a leg past 0 hops also runs the nearer of them. Present when a leg was cut beside such a run. */
  readonly unrunAtHead?: readonly string[];
  /** The test files in `skip` that no record holds: the mainline added them, and they are left to it. */
  readonly added?: readonly string[];
  /**
   * Under `--local`, the rung a reading the record could not answer fell to
   * (the changed files' importers), the reason, the test files that rung
   * left, which `skip` holds, and the test files it chose. Absent otherwise.
   */
  readonly fell?: { readonly rung: 'importers'; readonly from: string; readonly left: readonly string[]; readonly selected: readonly string[] };
}

/**
 * Decide what a foreign runner may skip.
 *
 * Pure, and takes the journal as a value: reading a binary snapshot out of a
 * user cache and walking git for a diff both belong to the caller, which is
 * what makes every rule above assertable with no cache, no repository and no
 * suite.
 */
export function skippableTests(input: SelectInput): TestSelection {
  const base = {
    ground: input.ground.kind,
    skip: [] as readonly string[],
    at: input.at,
    ...(input.commit === undefined ? {} : { commit: input.commit }),
    ...(input.source === undefined ? {} : { source: input.source }),
    unread: [] as readonly string[],
    stale: [] as readonly string[],
    ...(input.install === undefined ? {} : { install: input.install }),
    // Which record answered is the first note, before any other note about it.
    notes: [
      ...(input.source === undefined ? [] : [input.source.says]),
      ...(input.standing ?? []),
      ...(input.resting ?? []),
      ...(input.install?.says ?? []),
    ],
  };

  if (input.ground.kind === 'no-journal') {
    return {
      ...base,
      widened: `no execution journal at ${input.at}`,
      because: 'nothing to narrow by, so every test file runs',
    };
  }

  if (input.ground.kind === 'no-coverage') {
    return {
      ...base,
      widened: `the record at ${input.at} holds no coverage`,
      because: 'the run that wrote it instrumented no module, so every test file runs',
    };
  }

  if (input.ground.kind === 'no-diff') {
    return {
      ...base,
      widened: input.ground.unwritten !== undefined
        ? `git could not write the working state as a tree to read what changed since ${input.ground.from}: ${input.ground.unwritten}`
        : `cannot read what changed since ${input.ground.from}`,
      because: 'no diff, so every test file runs',
    };
  }

  if (input.ground.kind === 'no-install') {
    return {
      ...base,
      widened: input.ground.whole,
      because: 'the reach of the change is unknown, so every test file runs',
    };
  }

  if (input.ground.kind === 'before') {
    return {
      ...base,
      rests: input.ground.rests,
      widened: input.ground.whole,
      because: 'what a suite rests on runs before every test in it, so every test file runs',
    };
  }

  const { whole, entered, unread, declined, ignored, stale, readings, because, incomplete, unfollowed } = input.ground.narrowing;
  const { mainline } = input.ground;
  const notes = [
    ...base.notes,
    ...(mainline === undefined ? [] : mainline.says),
    ...unreadNotes(unread),
    ...declinedNotes(declined ?? []),
    ...ignoredNotes(ignored ?? []),
    ...startedNotes(input.ground.narrowing),
    ...recordingNotes(stale, input.commit, input.given === true),
  ];
  const measured = {
    ...base,
    notes,
    unread,
    ...(declined === undefined ? {} : { declined }),
    ...(ignored === undefined ? {} : { ignored }),
    stale,
    ...(readings === undefined ? {} : { readings }),
    ...(incomplete === undefined ? {} : { incomplete }),
    ...(unfollowed === undefined ? {} : { unfollowed }),
    recorded: { whole: whole.length, entered: entered.length },
  };

  if (whole.length === 0) {
    return {
      ...measured,
      ...(unfollowed === undefined
        ? {
            widened: 'the journal holds no whole observation of any test file',
            because: 'nothing recorded whole, so every test file runs',
          }
        : {
            widened: 'every test file recorded whole may have started a Node program the record did not follow',
            because: 'what the started programs load is unknown, so every test file runs',
          }),
    };
  }

  const reached = new Set([...entered, ...(mainline?.tests ?? [])]);
  const unreached = whole.filter((test) => !reached.has(test));

  return {
    ...measured,
    skip: mainline === undefined ? unreached : [...unreached, ...mainline.tests, ...mainline.added].sort(codeUnitOrder),
    ...(mainline === undefined || mainline.added.length === 0 ? {} : { added: mainline.added }),
    ...(because === undefined ? {} : { causes: because }),
    because:
      `skipping ${unreached.length} of ${many(whole.length, 'test file')} recorded whole: none covered a changed ` +
      `line${input.install === undefined ? '' : ' or entered a file the install moved'}; ${mainline === undefined || mainline.tests.length === 0 ? '' : `${mainline.tests.length} left to the mainline; `}every other test file runs`,
  };
}

/**
 * The answer, for the runner. Nothing but skip data reaches stdout.
 *
 * An empty skip list prints nothing at all in the three shell formats, which is
 * the reading a shell already has: `vitest $(variance select --format vitest)`
 * with nothing substituted is `vitest`, the whole suite. Everything explaining
 * the answer goes to stderr instead, so a command substitution cannot pick up a
 * sentence and hand it to a runner as a path.
 *
 * `json` is the one format where the explanation belongs on stdout, because
 * there the consumer is a program that asked for the whole reading and the
 * field names keep the two apart.
 *
 * `root` is where the journal's paths are relative to, and the two shell
 * formats both need it for the same reason from opposite directions: a runner
 * matches an ignore pattern against a place on disk, and a journal speaks in
 * paths relative to the repository. Jest gets an anchored expression because it
 * is handed absolute paths to match; vitest gets the absolute path itself.
 */
export function formatSelection(
  selection: TestSelection,
  format: SelectFormat,
  root: string,
): string {
  if (format === 'json') return `${JSON.stringify(jsonOf(selection), null, 2)}\n`;
  if (selection.skip.length === 0) return '';

  const lines =
    format === 'plain'
      ? selection.skip
      : format === 'vitest'
        ? // Absolute, because a workspace is many projects and a project matches
          // an exclude pattern against its own directory rather than against the
          // root the journal counts from. A path the record holds is relative to
          // the workspace and relative to nothing any project holds, so a
          // relative pattern matches in none of them and the narrowed run is the
          // whole suite — silently, since an exclusion that matches nothing is
          // not an error anywhere.
          selection.skip.map((test) => `--exclude=${resolve(root, test)}`)
        : // `--testPathIgnorePatterns` replaces jest's default rather than adding
          // to it, so the default has to be handed back or a run that skips four
          // test files also walks `node_modules`.
          ['--testPathIgnorePatterns=/node_modules/', ...selection.skip.map(jestIgnore)];

  return `${lines.join('\n')}\n`;
}

/**
 * One skipped path as a regular expression jest will match and nothing else
 * will.
 *
 * Jest tests its ignore patterns against the *absolute* path of every test
 * file, so an anchor at the front is unavailable — the rootDir prefix is not
 * ours to write. `/` before the path and `$` after it is the next best: the
 * pattern then matches at a path boundary and at the end, so `src/a.test.ts`
 * cannot also ignore `src/ba.test.ts`. What survives is a path that repeats
 * under two roots of one monorepo, and the relative path we emit already
 * carries the package, so it takes a duplicated directory structure to collide.
 * Over-matching here skips a test, so it is worth the sentence.
 */
function jestIgnore(test: string): string {
  const escaped = test.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const boundary = escaped.startsWith('/') || escaped.startsWith('\\.') ? '' : '/';
  return `--testPathIgnorePatterns=${boundary}${escaped}$`;
}

/**
 * What an operator is told, on stderr, every time.
 *
 * Printed whichever way the answer went, and printed *first* when nothing was
 * skipped, because an empty stdout is the one outcome a person cannot read. A
 * runner's own output follows this on the same terminal, so it is a short block
 * rather than a report.
 */
export function selectionNotes(selection: TestSelection): string {
  // A widened answer is said once: `because` restates "every test file runs",
  // which `skipping nothing` already says. `json` keeps both fields.
  const lines =
    selection.widened === undefined
      ? [`${selection.because}.`]
      : [`skipping nothing: ${selection.widened}.`];

  for (const note of selection.notes) lines.push(`${note}.`);
  lines.push(...readingLines(selection.readings ?? []));

  return `${lines.join('\n')}\n`;
}
