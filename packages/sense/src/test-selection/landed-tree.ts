/**
 * What differs from the commit a run lands at, and which texts the run held.
 *
 * Git is asked once per landing. Its answer decides which record the run is
 * written to (`landing.ts`), names the text each row was cut from, and, for a
 * run over uncommitted edits, says by digest which texts those were. No text is
 * kept: a reader compares digests with the checkout it stands in.
 */

// compass: variance-authority.reach

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { digestString } from '../digest.js';
import { namesOnDisk } from '../tree.js';
import { workingTreeChanges, type WorkingTreeChanges } from '../working-tree-changes.js';
import { AGENT_DIFF, readAgentDiff } from './agent-diff.js';
import { commitOf } from './commit.js';
import type { CoverageModule, CoverageTest, TestCoverage } from './coverage.js';
import { blobsAt, textsAt } from './recorded-text.js';
import { repositoryRoot } from './repository-root.js';
/** The checkout a run lands in: its top, its commit, and what git says differs from it. */
export interface LandedTree {
  readonly repository: string;
  /** The commit checked out when git was asked. Every read of a committed text names it, since `HEAD` moves. */
  readonly commit: string;
  readonly changes: WorkingTreeChanges;
  /** Edits supplied by the checkout writer, kept in the local record. */
  readonly agent?: true;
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
  const file = process.env[AGENT_DIFF];
  if (file !== undefined) {
    const commit = process.env['VARIANCE_AUTHORITY_SINCE'];
    const evidence = await readAgentDiff(repository, file, commit);
    return evidence === undefined || commit === undefined ? undefined : { repository, commit, changes: evidence.changes, agent: true };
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
 * a landing of shards could not settle (`shardsTexts`). A reader charges a
 * `null` file whole.
 */
export type KeptTexts = Readonly<Record<string, string | null>>;

/**
 * The texts `current` ran over where its commit does not hold them: every file
 * git says differs from `HEAD`, in code-unit order. No run says which data
 * files its tests read, so a file the run did not measure is named as well,
 * and whoever reads the record asks which tests import it.
 *
 * A module or a precondition is named by the digest the run recorded, not
 * the disk's. One named by two digests is `null`, since either would hide the
 * tests that held the other. An install file is named by `installed`. Any other
 * file is `null`: the run observed no text of it.
 * `undefined` with no tree to ask, which is outside a checkout or git not answering.
 */
export function ranOverTexts(
  tree: LandedTree | undefined,
  current: Pick<TestCoverage, 'modules'> & { readonly tests: readonly Pick<CoverageTest, 'preconditions'>[] },
  installed: Readonly<Record<string, string | null>> = {},
): KeptTexts | undefined {
  if (tree === undefined) return undefined;
  const moved = new Set([...tree.changes.changed, ...tree.changes.gone]);
  const texts = new Map<string, string | null>();
  const name = (file: string, digest: string): void => {
    if (moved.has(file)) texts.set(file, !texts.has(file) || texts.get(file) === digest ? digest : null);
  };
  for (const module of current.modules) name(module.file, module.sourceDigest);
  for (const test of current.tests) for (const held of test.preconditions) name(held.name, held.digest);
  // An install file is read once, for the install comparison (`kept-install.ts`); any other has no text observed.
  for (const file of moved) if (!texts.has(file)) texts.set(file, installed[file] ?? null);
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

/** The checkout a run lands in, and what its record leaves behind. */
export interface LandedOn {
  readonly tree?: LandedTree;
  /** Tests that leave the record. */
  readonly drop?: readonly string[];
}
