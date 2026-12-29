/** Value-only cases from the JavaScript selector used as migration references. */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { ExecutionNarrowing, TestDistance } from '@variance-authority/sense/narrowing';
import type { LeftToMainline } from './mainline-owned.fixture.js';
import { many } from './prose-counts.js';
import type { SelectInstall } from './select-beyond.js';
import type { FallbackAnswer } from './select-fallback.fixture.js';
import { declinedNotes, ignoredNotes, recordingNotes, unreadNotes } from './select-notes.fixture.js';
import type { TestSelection } from './select.js';
import type { RecordSource } from './suite-base.js';

/**
 * What the journal answered, or why it did not.
 *
 * States rather than an optional reading, because *no snapshot*, *a snapshot
 * with no coverage*, *no diff*, *no install to compare*, *a diff that moved what the suite rests on*
 * and *a snapshot that answered* are different claims and only the last
 * is about the tests. Collapsing the others into an empty narrowing would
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
      /** The test files left to the mainline, which `narrowing.entered` no longer holds (`mainline-owned.ts`). */
      readonly mainline?: LeftToMainline;
      /** The test files the record does not hold that import no changed file (`unrecordedBy`). */
      readonly unrecorded?: readonly string[];
      /** What is said of them. */
      readonly unrecordedNote?: string;
      /** Those that import one, which `narrowing.incomplete` holds too. */
      readonly unheld?: readonly string[];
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
 * observation the imports choose, over what every stand and install moved.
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
  /** What the imports selected when the record could not narrow. */
  readonly fell?: FallbackAnswer;
  /** The suite is a job: a command no import reaches, which every doubt runs. */
  readonly job?: true;
  readonly ground: SelectGround;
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
  const reading = readingOf(input);
  if (input.job === undefined || reading.widened === undefined) return reading;
  return {
    ...reading,
    widened: input.ground.kind === 'before' ? reading.widened : `${reading.widened}, so the job runs`,
    because: 'a job is a command that no import reaches, so every doubt runs it',
  };
}

function readingOf(input: SelectInput): TestSelection {
  const base = {
    ground: input.ground.kind,
    ...(input.job === undefined ? {} : { job: input.job }),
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

  const { whole, entered, unread, declined, ignored, stale, readings, because, incomplete } = input.ground.narrowing;
  const { mainline, unrecorded = [], unrecordedNote, unheld = [] } = input.ground;
  const notes = [
    ...base.notes,
    ...(mainline === undefined ? [] : mainline.says),
    ...(unrecordedNote === undefined ? [] : [unrecordedNote]),
    ...unreadNotes(unread),
    ...declinedNotes(declined ?? []),
    ...ignoredNotes(ignored ?? []),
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
    ...(unheld.length === 0 ? {} : { unheld }),
    recorded: { whole: whole.length, entered: entered.length },
  };

  // A test file recorded in part runs and one not recorded is the imports' to answer, so only a job is left with a doubt.
  if (whole.length === 0 && input.job !== undefined) {
    return {
      ...measured,
      widened: 'the journal holds no whole observation of the job',
      because: 'nothing recorded whole, so every test file runs',
    };
  }

  const reached = new Set([...entered, ...(mainline?.tests ?? [])]);
  const unreached = whole.filter((test) => !reached.has(test));

  return {
    ...measured,
    skip: [...new Set([...unreached, ...unrecorded, ...(mainline === undefined ? [] : [...mainline.tests, ...mainline.added])])].sort(codeUnitOrder),
    ...(mainline === undefined || mainline.tests.length === 0 ? {} : { mainline: mainline.tests }),
    ...(mainline === undefined || mainline.added.length === 0 ? {} : { added: mainline.added }),
    ...(because === undefined ? {} : { causes: because }),
    because: whole.length === 0
      ? 'no test file is recorded whole, so the record skips none; a test file this record does not hold runs when it imports a changed file'
      : `skipping ${unreached.length} of ${many(whole.length, 'test file')} recorded whole: none covered a changed ` +
      `line${input.install === undefined ? '' : ' or entered a file the install moved'}; ${mainline === undefined || mainline.tests.length === 0 ? '' : `${mainline.tests.length} left to the mainline; `}${input.job === undefined ? 'a test file this record does not hold runs when it imports a changed file' : 'every doubt runs the job'}`,
  };
}
