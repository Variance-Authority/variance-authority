// compass: variance-authority.reach
/**
 * A checkout that changed only Markdown no test reads, past a record its
 * mainline is ahead of.
 *
 * A record behind the checkout's merge base M charges every test the
 * mainline's commits since it reach (ADR-0062), because the checkout's own
 * change may break one through a load no record saw. Markdown that no record
 * holds, no edge of the working tree's graph reaches and no suite declares can
 * break none, so the tree runs as M does and those tests are the mainline's.
 *
 * A file any of those answers names leaves the selection as it was, and so does
 * one the checkout deleted or renamed. So does a checkout that changed nothing:
 * that is the mainline's own job at M, and nobody else runs what it would leave.
 *
 * Not guarded: the mainline's commits past the record make a test read, through
 * `fs` or a computed load, the Markdown this checkout changes. The test meets
 * the change at the mainline's next record.
 */

import type { Relations } from '@variance-authority/core/relate';
import { diffNames, isTestPath } from '@variance-authority/sense/checkout';
import { changeOfFiles } from '@variance-authority/sense/change';
import type { ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import type { Snapshot } from '@variance-authority/sense/record-location';
import { recordAgainst } from './resources.js';
import { restsOf } from './select-before.js';
import { mainlineFork } from './select-local.js';
import { gitIn } from './since.js';

/** Markdown alone: an `.mdx` file is a module. */
const MARKDOWN = /\.(?:md|markdown)$/i;

/** A checkout whose own change is Markdown, on a mainline past the record. */
export interface MarkdownOnly {
  /** The commit the record was made at. */
  readonly recorded: string;
  /** The checkout's merge base with the mainline. */
  readonly base: string;
  /** The files the checkout changed from `base` to the working tree, untracked ones included. */
  readonly own: readonly string[];
  /** The files named or placed as tests that the mainline added past the record, so no record holds them. */
  readonly added: readonly string[];
}

/** The test files a selection leaves to the mainline, and the commits they are left between. */
export interface LeftToMainline {
  /** Those the suite's record holds whole, which are the ones counted. */
  readonly tests: readonly string[];
  /** Those the mainline added. They may be another suite's, as only its runner can say, so they are skipped and not counted. */
  readonly added: readonly string[];
  readonly says: readonly string[];
}

/**
 * What the checkout at `here` changed from its merge base to `snapshot`, when
 * that is Markdown alone, none of it deleted, and `recorded` is behind the merge base; `undefined`
 * otherwise, and when git cannot say. `changed` is the files moved since
 * `recorded`: git is asked nothing more when none is Markdown.
 */
export async function markdownOnly(here: string, recorded: string, snapshot: Extract<Snapshot, { tree: string }>, changed: readonly string[]): Promise<MarkdownOnly | undefined> {
  if (!changed.some((file) => MARKDOWN.test(file))) return undefined;
  const base = await mainlineFork(here);
  if (base === undefined || base === recorded) return undefined;
  const git = gitIn(here, snapshot.env);
  const names = (from: string, to: string, ...how: string[]) => git(...diffNames(from, to, ...how)).split('\0').filter(Boolean);
  try {
    const own = names(base, snapshot.tree);
    if (own.length === 0 || !own.every((file) => MARKDOWN.test(file))) return undefined;
    // A deleted file, a rename's old name included, is in no graph of the tree, so an import it breaks names nobody.
    if (names(base, snapshot.tree, '--diff-filter=D').length > 0) return undefined;
    // Exits 1, and so throws, when the record is not in the merge base's history.
    git('merge-base', '--is-ancestor', recorded, base);
    return { recorded, base, own, added: names(recorded, base, '--diff-filter=A').filter(isTestPath) };
  } catch {
    return undefined;
  }
}

/**
 * Whether no test reads `own`: the record at `at` holds nothing about any of
 * them, as a module or a precondition, the graph has no place for them, and no
 * suite rests on them. A suite's `ignore` and `unmeasured` are not asked: they
 * say what a change selects, not what a test reads.
 */
export async function readByNoTest(here: string, root: string, at: string, relations: Relations, own: readonly string[]): Promise<boolean> {
  const answer = await recordAgainst(here, changeOfFiles(own), { relations, at, checkout: root, undone: false });
  const unread = new Set(answer?.narrowing.unread);
  return own.every((file) => unread.has(file)) && (await restsOf(here, undefined, own)).rests.length === 0;
}

/**
 * The tests of `narrowing` the mainline's commits reach, and apart from them
 * the files it added as tests: `undefined` when there are neither. A test the
 * record never saw whole runs whatever changed, so it is not left.
 */
export function leftToMainline(narrowing: ExecutionNarrowing, { recorded, base, added: files }: MarkdownOnly): LeftToMainline | undefined {
  // With nothing recorded whole the suite runs whatever changed.
  if (narrowing.whole.length === 0) return undefined;
  const entered = new Set(narrowing.entered);
  const tests = narrowing.whole.filter((test) => entered.has(test));
  // A run of this checkout's own may have recorded one since.
  const held = new Set([...narrowing.whole, ...narrowing.incomplete ?? []]);
  const added = files.filter((file) => !held.has(file));
  if (tests.length === 0 && added.length === 0) return undefined;
  const commits = `from ${recorded.slice(0, 12)} to ${base.slice(0, 12)}`;
  const why = 'this checkout changes only Markdown that no test reads';
  const [count, them] = tests.length === 1 ? ['1 test file is', 'it'] : [`${tests.length} test files are`, 'them'];
  return {
    tests,
    added,
    says: [
      ...(tests.length === 0 ? [] : [`${count} left to the mainline, whose commits ${commits} selected ${them}: ${why}`]),
      ...(added.length === 0 ? [] : [`a test file the mainline added ${commits} is left to it too, where this suite collects one: ${why}`]),
    ],
  };
}
