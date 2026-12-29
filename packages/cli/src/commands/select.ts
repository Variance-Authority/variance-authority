/**
 * `variance select` — the skip list, for a runner this tool does not drive.
 *
 * It emits what to skip, never what to run. The journal speaks only for the
 * tests it recorded whole; the imports speak for a test file it does not hold,
 * which runs when it changed or imports a changed file and is skipped otherwise.
 * `entered` coming back empty means the diff
 * reached nobody recorded, which is the longest honest skip list; `journey.ts`
 * holds that apart from an instruction to run nothing.
 *
 * Skipping nothing is also what a broken invocation looks like, so each reading
 * that could not be made ({@link SelectGround}) is a sentence on stderr, never
 * an empty stdout. A reading that was made and found nothing is an answer.
 */

import { resolve } from 'node:path';
import { readingLines, type FileReading } from '@variance-authority/sense/change';
import type { SelectionCause, TestDistance } from '@variance-authority/sense/narrowing';
import { jsonOf } from './select-json.js';
import type { SelectInstall } from './select-beyond.js';
import type { RecordSource } from './suite-base.js';

/** How the answer is written for whoever is about to run the tests. */
export type SelectFormat = 'plain' | 'json' | 'vitest' | 'jest';

/**
 * What the journal answered, or why it did not.
 *
 * *No snapshot*, *a snapshot with no coverage*, *no diff*, *no install to
 * compare*, *a diff that moved what the suite rests on* and *a snapshot that
 * answered* are different claims, and only the last is about the tests.
 */
export type SelectGround = 'read' | 'no-journal' | 'no-coverage' | 'no-diff' | 'no-install' | 'before';

export interface TestSelection {
  /** Which reading was made, or which could not be. */
  readonly ground: SelectGround;

  /**
   * Test files the journal proves this diff did not reach.
   *
   * A skip list. Empty means *skip nothing*, never *run nothing*, and
   * {@link TestSelection.widened} says why nothing was ruled out.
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

  /** The suite is a job, a command and not a test file, so a widened answer runs that one command. */
  readonly job?: true;

  /** One sentence for the operator, whichever way it went. */
  readonly because: string;

  /** The changed files that moved what the suite rests on; present exactly when `ground` is `before`. */
  readonly rests?: readonly string[];

  /**
   * Why each test the change reached was selected, as the narrowing named it.
   * Present when the record narrowed and its reading names why.
   */
  readonly causes?: readonly SelectionCause[];

  /**
   * Test files that run without a whole observation: those recorded in part,
   * where absence is no evidence, and those of `unheld`.
   */
  readonly incomplete?: readonly string[];

  /** The test files the record does not hold at all, which run because they import a changed file. */
  readonly unheld?: readonly string[];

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
   * shard (`Leg.partition`): those the record placed in its range; or, when the
   * imports chose, every file a changed file reaches, of which the runner runs
   * those it discovers. Absent, every file not in `skip`
   * runs: a file the record never saw is in it when it imports no changed file.
   */
  readonly only?: readonly string[];
  /** How far the change travelled to each test it entered. Present when a leg cut a narrowed selection. */
  readonly distances?: readonly TestDistance[];
  /** The test files the run landed at HEAD left unrun: a leg past 0 hops also runs the nearer of them. Present when a leg was cut beside such a run. */
  readonly unrunAtHead?: readonly string[];
  /** The recorded test files in `skip` that only the mainline's commits reach, left to its own run. */
  readonly mainline?: readonly string[];
  /** The test files in `skip` that no record holds: the mainline added them, and they are left to it. */
  readonly added?: readonly string[];
  /**
   * Where the record could not answer, so the changed files' importers did:
   * the reason, the test files they left, which `skip` holds, and the test
   * files they chose. Absent otherwise.
   */
  readonly fell?: { readonly rung: 'importers'; readonly from: string; readonly left: readonly string[]; readonly selected: readonly string[] };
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
