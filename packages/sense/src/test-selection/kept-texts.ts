/**
 * The text a run recorded over, kept when its commit does not hold it.
 *
 * A recording's line ranges are coordinates in the text the suite ran over, and
 * the recorder writes only a digest of that text beside the rows. When the tree
 * was clean the commit on the label holds the text, and the reader finds it
 * there. A suite is recorded by being run, though, and in a developer's loop or
 * an agent's the tree is dirty when it runs: edit, `yarn test`, then commit or
 * revert. The commit does not hold that text, and without it every region of
 * the module was charged, every time, until somebody recorded over a clean tree.
 *
 * The landing had the text in hand. So it keeps it: for each recorded module
 * git says is dirty, the text on disk is written to the layer's `.texts/`,
 * named by its digest — the value `modules.source` already holds. A reader asks
 * by that digest, and a text found is checked against it again, so a store
 * that was tampered with or cut short answers nothing rather than something
 * wrong.
 *
 * Content-addressed, so where a text is written does not decide what it means:
 * a worktree reads its own layer and then the primary checkout's, and a text
 * the primary kept serves the record a worktree was seeded from.
 *
 * `.texts` is dotted for the reason `.work` is: a layer's other directories are
 * record-store labels, which are caller-chosen and cannot begin with a dot.
 */

// compass: variance-authority.reach

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { native, nativeRefusal } from '../addon.js';
import { digestString } from '../digest.js';
import type { NativeCommitTexts } from '../native-commit-text.js';
import { movedSince } from '../text-digests.js';
import { namesOnDisk } from '../tree.js';
import { workingTreeChanges, type WorkingTreeChanges } from '../working-tree-changes.js';
import { layeredFiles, repositoryLayers } from './cache-layers.js';
import type { TestCoverageView } from './format-view.js';
import type { CoverageModule, CoverageTest, TestCoverage } from './coverage.js';
import { findModules, findString } from './lookup.js';
import { blobsAt } from './recorded-text.js';
import { repositoryRoot } from './repository-root.js';

/** The directory inside a layer the kept texts are written to, as `kept_texts.rs` names it. */
export const KEPT_TEXTS = '.texts';

/** The addon's `kept_texts.rs`, which keeps a text in a layer, reads one back by its digest and lists them. */
// TODO: nothing prunes `.texts`; a text no recording's row names any more is
// dead weight, and removing it needs prune to ask every record in the layer.
function keptByAddon(): Required<Pick<NativeCommitTexts, 'keptText' | 'keptDigests'>> {
  const addon = native();
  if (addon?.keptText === undefined || addon.keptDigests === undefined) {
    throw new Error(`the texts a landing kept are read by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  }
  return { keptText: addon.keptText, keptDigests: addon.keptDigests };
}

/** The checkout a landing keeps texts for: its top, the layer they go to, and what git says differs from `HEAD`. */
export interface LandedTree {
  readonly repository: string;
  readonly top: string;
  readonly changes: WorkingTreeChanges;
  /** When the run that lands began, from `Date.now()`: a file written after it holds a text its tests may not have read. */
  readonly startedAt: number;
}

/**
 * The checkout `root` is in, asked once per landing for every text it keeps.
 * `undefined` outside a checkout or when git does not answer, which keeps
 * nothing. Never throws. A caller that does not know when its run began is
 * taken to have run since its process did.
 */
export async function landedTree(root: string, cacheRoot?: string, startedAt = Math.floor(performance.timeOrigin)): Promise<LandedTree | undefined> {
  let repository: string;
  let top: string;
  try {
    repository = repositoryRoot(root);
    ({ top } = repositoryLayers(repository, cacheRoot));
  } catch {
    return undefined;
  }
  // Asked as the scan asks it, so a checkout's untracked cache answers it.
  const changes = await workingTreeChanges(repository, '');
  return changes === undefined ? undefined : { repository, top, changes, startedAt };
}

/**
 * Keep the text of every module `record` holds that git says differs from
 * `HEAD`, when the text on disk is the one the record's row was cut from.
 *
 * Git answers which files are dirty; nothing here hashes the checkout. A dirty
 * file whose text on disk has moved again since the run — an edit made while
 * the suite ran — hashes to no row's digest and is not kept, so the reader
 * charges it whole, as before, rather than reading a text the tests never ran.
 *
 * Returns the digests it kept. Never throws: a text that could not be kept is
 * a module charged whole later, which is the answer that was given before any
 * text was kept.
 */
export async function keepRecordedTexts(tree: LandedTree | undefined, record: TestCoverageView): Promise<readonly string[]> {
  if (record.commit === undefined || tree === undefined) return [];
  const { repository, top, changes } = tree;
  const kept: string[] = [];
  for (const file of changes.changed) {
    const rows = findModules(record, file).filter((module) => record.moduleInstrumented.at(module) === 1);
    if (rows.length === 0) continue;
    const digests = new Set(rows.map((module) => record.string(record.moduleSource.at(module))));
    let text: string;
    try {
      text = await readFile(resolve(repository, file), 'utf8');
    } catch {
      continue;
    }
    const digest = digestString(text);
    if (!digests.has(digest)) continue;
    if (await keepText(top, digest, text)) kept.push(digest);
  }
  return kept;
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
    ...clean.length === 0 ? [] : blobsAt(tree.repository, new Map([['HEAD', clean]])).get('HEAD') ?? [],
    ...await namesOnDisk(tree.repository, asked.filter((file) => dirty.has(file))),
  ]);
  // A dirty one only when the disk holds the text its row was cut from, as `keepRecordedTexts` keeps one:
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
 * differed or may have and is not known: a file written while the suite ran,
 * one deleted or unreadable, or one a landing of shards could not settle
 * (`shardsTexts`). A reader charges that file whole.
 */
export type KeptTexts = Readonly<Record<string, string | null>>;

/**
 * The texts `current` ran over where its commit does not hold them: every file
 * git says differs from `HEAD`, in code-unit order. No run says which data
 * files its tests read, so a file the run did not measure is named as well,
 * and whoever reads the record asks which tests import it.
 *
 * A module, then a precondition, is named by the digest the run recorded, not
 * the disk's: one edited again while the suite ran is named by the text the
 * tests ran over, which `keepRecordedTexts` then has no text for. One the tests
 * named by two digests is named by the first test's. Any other file is digested
 * here, and is `null` when it was written after the run began. `undefined` with
 * no tree to ask, which is outside a checkout or git not answering.
 */
export function ranOverTexts(
  tree: LandedTree | undefined,
  current: Pick<TestCoverage, 'modules'> & { readonly tests: readonly Pick<CoverageTest, 'preconditions'>[] },
): KeptTexts | undefined {
  if (tree === undefined) return undefined;
  const moved = new Set([...tree.changes.changed, ...tree.changes.gone]);
  const texts = new Map<string, string | null>();
  for (const module of current.modules) {
    if (moved.has(module.file)) texts.set(module.file, module.sourceDigest);
  }
  for (const test of current.tests) {
    for (const { name, digest } of test.preconditions) {
      if (moved.has(name) && !texts.has(name)) texts.set(name, digest);
    }
  }
  const unmeasured = [...moved].filter((file) => !texts.has(file));
  const paths = unmeasured.map((file) => resolve(tree.repository, file));
  const digests = textsOnDisk(paths);
  const read = new Map(paths.map((path, at) => [path, digests[at]]));
  // Asked after the digests are read, so a write that lands during the read is counted too.
  const written = movedSince(read.keys(), tree.startedAt);
  for (const file of unmeasured) {
    const path = resolve(tree.repository, file);
    texts.set(file, written.has(path) ? null : read.get(path) ?? null);
  }
  return Object.fromEntries([...texts].sort(([a], [b]) => codeUnitOrder(a, b)));
}

/**
 * The digest of the text at each of `paths`, in order; `null` for one there is
 * none to read at, as at a deleted file or a submodule's folder. One path that
 * cannot be read fails the whole call, so the others are then read one by one.
 */
function textsOnDisk(paths: readonly string[]): readonly (string | null)[] {
  try {
    return native()?.readDigests?.([...paths]) ?? paths.map(() => null);
  } catch {
    return paths.length === 1 ? [null] : paths.flatMap((path) => textsOnDisk([path]));
  }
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

/**
 * Write `text` into the layer at `top` under `digest`, its own digest, unless
 * it is there already. `false` when it could not be written.
 */
export async function keepText(top: string, digest: string, text: string): Promise<boolean> {
  return native()?.keepText?.(top, digest, text) ?? false;
}

/**
 * The layers a reader looks for a kept text in: this checkout's first, then the
 * primary checkout's. None when the checkout's cannot be found, which finds no text.
 */
export function keptLayers(root: string, cacheRoot?: string): string[] {
  try {
    return [...layeredFiles(repositoryLayers(root, cacheRoot), '')];
  } catch {
    return [];
  }
}

/**
 * A reader of kept texts for `root`, in its {@link keptLayers}. `undefined` when
 * no layer kept the digest, or the file found does not hash to it.
 */
export function keptTexts(root: string, cacheRoot?: string): (digest: string) => string | undefined {
  let layers: string[] | undefined;
  return (digest) => {
    layers ??= keptLayers(root, cacheRoot);
    return keptByAddon().keptText(layers, digest) ?? undefined;
  };
}

/**
 * A lister of every digest a landing kept a text for, in the {@link keptLayers}
 * of `root`: one directory read per layer, and no text read.
 *
 * A reader asks it to find what the diff from the commit cannot name: a module
 * recorded over an edit that has since been undone (`recordedOverKept`).
 */
export function keptDigests(root: string, cacheRoot?: string): () => readonly string[] {
  return () => keptByAddon().keptDigests(keptLayers(root, cacheRoot));
}

/**
 * The paths of the instrumented rows cut from one of the kept `digests` that
 * `named` does not hold, code-unit sorted.
 *
 * A row cut from a kept text was recorded over an edit. When the diff from the
 * commit does not name its file, the file is back at the commit's text: the
 * edit was undone, and the undo is a change the tests that ran the edit have
 * not run. A row no test entered is what an earlier run left: every test that
 * ran the edit has run again since.
 */
export function recordedOverKept(
  coverage: TestCoverageView,
  digests: readonly string[],
  named: (file: string) => boolean,
): readonly string[] {
  const ids = new Set<number>();
  for (const digest of digests) {
    const id = findString(coverage, digest);
    if (id !== undefined) ids.add(id);
  }
  if (ids.size === 0) return [];
  const files = new Set<string>();
  for (let module = 0; module < coverage.moduleSource.length; module += 1) {
    if (!ids.has(coverage.moduleSource.at(module)) || coverage.moduleInstrumented.at(module) !== 1) continue;
    const file = coverage.string(coverage.modulePath.at(module));
    if (!named(file) && isEntered(coverage, module)) files.add(file);
  }
  return [...files].sort(codeUnitOrder);
}

/** Whether every one of `rows`, a file's rows by name, was cut from the text `digest` names. */
export function cutFromText(coverage: TestCoverageView, rows: ReadonlyMap<string, readonly number[]>, digest: string): boolean {
  const id = findString(coverage, digest);
  return id !== undefined && [...rows.values()].every((modules) => modules.every((module) => coverage.moduleSource.at(module) === id));
}

/** Whether some test entered or loaded a region of `module`. */
function isEntered(coverage: TestCoverageView, module: number): boolean {
  for (let block = coverage.moduleBlocks.at(module); block < coverage.moduleBlocks.at(module + 1); block += 1) {
    if (coverage.crossings.members(coverage.blockSet.at(block)).length > 0) return true;
  }
  return false;
}
