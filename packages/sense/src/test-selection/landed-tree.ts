/**
 * What differs from the commit a run lands at, and which texts the run held.
 *
 * Git is asked once per landing. Its answer decides which record the run is
 * written to (`landing.ts`), names the text each row was cut from, and, for a
 * run over uncommitted edits, says by digest which texts those were. No text is
 * kept: a reader compares digests with the checkout it stands in.
 */

// compass: variance-authority.reach

import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { digestString } from '../digest.js';
import { namesOnDisk } from '../tree.js';
import { workingTreeChanges, type WorkingTreeChanges } from '../working-tree-changes.js';
import { commitOf } from './commit.js';
import type { CoverageModule, CoverageTest, TestCoverage } from './coverage.js';
import { isMissing } from './instrumented-modules.js';
import { blobsAt, textsAt } from './recorded-text.js';
import { repositoryRoot } from './repository-root.js';
/** The checkout a run lands in: its top, its commit, and what git says differs from it. */
export interface LandedTree {
  readonly repository: string;
  /** The commit checked out when git was asked. Every read of a committed text names it, since `HEAD` moves. */
  readonly commit: string;
  readonly changes: WorkingTreeChanges;
  /** Files edited on disk that the run rests on in none of its tests: it is a run of the commit, and their text is the commit's. */
  readonly apart?: readonly string[];
}

/** `tree` as a run of the commit alone sees it: nothing differs, and what does on disk is read at the commit. */
export function atCommitAlone(tree: LandedTree): LandedTree {
  return { repository: tree.repository, commit: tree.commit, changes: { changed: [], gone: [] }, apart: tree.changes.changed };
}

/** The commit's texts of the files `tree` holds apart, those among `files`; a file the commit lacks is left out. */
export function textsApart(tree: LandedTree | undefined, files: readonly string[]): ReadonlyMap<string, string> {
  const apart = new Set(tree?.apart);
  const asked = files.filter((file) => apart.has(file));
  return tree === undefined || asked.length === 0 ? new Map() : textsAt(tree.repository, new Map([[tree.commit, asked]])).get(tree.commit) ?? new Map();
}

/**
 * The checkout `root` is in, asked once per landing. `undefined` outside
 * a checkout or when git does not answer. Never throws.
 */
export async function landedTree(root: string): Promise<LandedTree | undefined> {
  let repository: string;
  try {
    repository = repositoryRoot(root);
  } catch {
    return undefined;
  }
  // Asked as the scan asks it, so a checkout's untracked cache answers it.
  // The commit on both sides of it: what differs is said of a `HEAD` that stood still.
  const before = await commitOf(repository);
  const changes = await workingTreeChanges(repository, '');
  const commit = await commitOf(repository);
  return changes === undefined || commit === undefined || commit !== before ? undefined : { repository, commit, changes };
}

/**
 * The name git gives the text each row a landing writes was cut from: each
 * module `current` recorded, and each of `onDisk`, carried modules cut again.
 * Named as the source index names a file, so a reader asks the index, not the
 * tree. Nothing with no `tree` to ask: the rows name no text.
 */
export async function landedNames(
  tree: LandedTree | undefined,
  current: readonly Pick<CoverageModule, 'file' | 'sourceDigest'>[],
  onDisk: ReadonlyMap<string, string>,
): Promise<ReadonlyMap<string, string>> {
  if (tree === undefined) return new Map();
  const dirty = new Set(tree.changes.changed);
  const gone = new Set(tree.changes.gone);
  const asked = [...new Set([...current.map((module) => module.file), ...onDisk.keys()])].filter((file) => !gone.has(file));
  // A clean module by the commit, whose text the run read unless it was edited and put back while it ran.
  const clean = asked.filter((file) => !dirty.has(file));
  const names = new Map([
    ...clean.length === 0 ? [] : blobsAt(tree.repository, new Map([[tree.commit, clean]])).get(tree.commit) ?? [],
    ...await namesOnDisk(tree.repository, asked.filter((file) => dirty.has(file))),
  ]);
  // A dirty one only when the disk holds the text its row was cut from, since
  // an edit made while the suite ran names a text the run never read.
  await Promise.all(current.filter((module) => dirty.has(module.file) && !onDisk.has(module.file)).map(async (module) => {
    let text: string;
    try {
      text = await readFile(resolve(tree.repository, module.file), 'utf8');
    } catch {
      names.delete(module.file);
      return;
    }
    if (digestString(text) !== module.sourceDigest) names.delete(module.file);
  }));
  return names;
}

/**
 * The text of each module a run ran over where it differs from its commit's:
 * the module's path, by the digest of that text. A runs record carries it with
 * the tests the run observed (`commit-runs.ts`), so a reader knows which text
 * each test ran over long after the tree has moved on. `null` is a text that
 * differed or may have and is not known: a file the run did not measure, or one
 * a landing of shards could not settle (`shardsTexts`). {@link ABSENT} is a file
 * that was not there while the run went. A reader charges a `null` file whole.
 */
export type KeptTexts = Readonly<Record<string, string | null>>;

/** What names the text of a file that was not there: no digest spells it. */
export const ABSENT = 'absent';

/**
 * The texts `current` ran over where its commit does not hold them: every file
 * git says differs from `HEAD`, in code-unit order. No run says which data
 * files its tests read, so a file the run did not measure is named as well,
 * and whoever reads the record asks which tests import it.
 *
 * A module or a precondition is named by the digest the run recorded, not
 * the disk's. One named by two digests is `null`, since either would hide the
 * tests that held the other. Any other file is named by the text on disk when
 * nothing touched it since the run's first test started, and is `null` otherwise.
 * `undefined` with no tree to ask, which is outside a checkout or git not answering.
 */
export async function ranOverTexts(
  tree: LandedTree | undefined,
  current: Pick<TestCoverage, 'modules'> & { readonly tests: readonly Pick<CoverageTest, 'preconditions' | 'start'>[] },
): Promise<KeptTexts | undefined> {
  if (tree === undefined) return undefined;
  const moved = new Set([...tree.changes.changed, ...tree.changes.gone]);
  const texts = new Map<string, string | null>();
  const name = (file: string, digest: string): void => {
    if (moved.has(file)) texts.set(file, !texts.has(file) || texts.get(file) === digest ? digest : null);
  };
  for (const module of current.modules) name(module.file, module.sourceDigest);
  for (const test of current.tests) for (const held of test.preconditions) name(held.name, held.digest);
  const started = current.tests.map((test) => test.start);
  const since = started.length === 0 || started.includes(undefined) ? undefined : Math.min(...started as number[]);
  await Promise.all([...moved].filter((file) => !texts.has(file)).map(async (file) => {
    texts.set(file, null);
    if (since !== undefined) texts.set(file, await untouchedSince(resolve(tree.repository, file), since));
  }));
  return Object.fromEntries([...texts].sort(([a], [b]) => codeUnitOrder(a, b)));
}

/**
 * `value` as texts or an install (`kept-install.ts`), read off a runs record:
 * an object naming each path with a digest or `null`. Anything else is
 * `undefined`, which a reader takes for texts, or an install, it does not know.
 */
export function keptTextsOf(value: unknown): KeptTexts | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  return Object.values(value).every((digest) => digest === null || typeof digest === 'string') ? (value as KeptTexts) : undefined;
}

/** The digest of the text at `path`, {@link ABSENT} when nothing was there, or `null` when it was written since `since`, in milliseconds, or is not a readable text. */
async function untouchedSince(path: string, since: number): Promise<string | null> {
  try {
    const at = await stat(path);
    if (Math.max(at.mtimeMs, at.ctimeMs) >= since) return null;
    const text = await readFile(path, 'utf8');
    return text.includes('\uFFFD') ? null : digestString(text);
  } catch (error) {
    return isMissing(error) && !(await emptiedSince(dirname(path), since)) ? ABSENT : null;
  }
}

/** Whether something left or entered the nearest directory over a file that is gone at `since` or later, so it may have been there. */
async function emptiedSince(directory: string, since: number): Promise<boolean> {
  try {
    return (await stat(directory)).mtimeMs >= since;
  } catch (error) {
    return !isMissing(error) || dirname(directory) === directory || emptiedSince(dirname(directory), since);
  }
}

/** The checkout a run lands in, and what its record leaves behind. */
export interface LandedOn {
  readonly tree?: LandedTree;
  /** Tests that leave the record. */
  readonly drop?: readonly string[];
}
