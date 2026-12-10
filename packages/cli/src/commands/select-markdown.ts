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
 * A file any of those answers names leaves the selection as it was. So does a
 * checkout that changed nothing: that is the mainline's own job at M, and
 * nobody else runs what it would leave.
 *
 * Not guarded: the mainline's commits past the record make a test read, through
 * `fs` or a computed load, the Markdown this checkout changes. The test meets
 * the change at the mainline's next record.
 */

import { affectedBy, idOf, RUNTIME_EDGES, type Relations } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { isTestPath } from '@variance-authority/sense';
import { changeOfFiles, type ExecutionNarrowing, type Snapshot } from '@variance-authority/sense/test-selection';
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
  readonly tests: readonly string[];
  readonly says: string;
}

/**
 * What the checkout at `here` changed from its merge base to `snapshot`, when
 * that is Markdown alone and `recorded` is behind the merge base; `undefined`
 * otherwise, and when git cannot say. `changed` is the files moved since
 * `recorded`: git is asked nothing more when none is Markdown.
 */
export async function markdownOnly(here: string, recorded: string, snapshot: Extract<Snapshot, { tree: string }>, changed: readonly string[]): Promise<MarkdownOnly | undefined> {
  if (!changed.some((file) => MARKDOWN.test(file))) return undefined;
  const base = await mainlineFork(here);
  if (base === undefined || base === recorded) return undefined;
  const git = gitIn(here, snapshot.env);
  const names = (...args: string[]) => git('diff', '--name-only', '-z', '--no-renames', ...args).split('\0').filter(Boolean);
  try {
    const own = names(base, snapshot.tree);
    if (own.length === 0 || !own.every((file) => MARKDOWN.test(file))) return undefined;
    // Exits 1, and so throws, when the record is not in the merge base's history.
    git('merge-base', '--is-ancestor', recorded, base);
    return { recorded, base, own, added: names('--diff-filter=A', recorded, base).filter(isTestPath) };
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
  if (answer === undefined) return false;
  const unread = new Set(answer.narrowing.unread);
  return own.every((file) => unread.has(file)) && (await restsOf(here, undefined, relations, own)).rests.length === 0;
}

/**
 * The tests of `narrowing` the mainline's commits reach, and those it added:
 * `undefined` when there are none. A test the record never saw whole runs
 * whatever changed, so it is not left.
 */
export function leftToMainline(narrowing: ExecutionNarrowing, relations: Relations, { recorded, base, added }: MarkdownOnly): LeftToMainline | undefined {
  // With nothing recorded whole the suite runs whatever changed.
  if (narrowing.whole.length === 0) return undefined;
  const entered = new Set(narrowing.entered);
  // A helper or a fixture beside the tests is loaded by one; a test is loaded by its runner.
  const isTest = (file: string) =>
    idOf(relations, 'file', file) !== undefined && affectedBy(relations, [file], { through: RUNTIME_EDGES }).files.every((one) => one === file);
  const tests = [...new Set([...narrowing.whole.filter((test) => entered.has(test)), ...added.filter(isTest)])].sort(codeUnitOrder);
  if (tests.length === 0) return undefined;
  const [count, them] = tests.length === 1 ? ['1 test file is', 'it'] : [`${tests.length} test files are`, 'them'];
  return {
    tests,
    says: `${count} left to the mainline, whose commits from ${recorded.slice(0, 12)} to ${base.slice(0, 12)} selected ${them}: this checkout changes only Markdown that no test reads`,
  };
}
