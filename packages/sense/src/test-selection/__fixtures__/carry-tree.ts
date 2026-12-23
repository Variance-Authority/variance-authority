/**
 * A walk's working tree as `variance select` reads it: the diff from the
 * record's commit, the text at that commit, and the texts landings kept. A
 * walk whose run was recorded over an uncommitted edit is asked here, because
 * the journey reader takes the commit's text as every row's frame. What is
 * owed a run is asked apart, of the record's incomplete tests.
 */

import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { readPublishedSources, updateSourceIndex } from '../../published.js';
import { layeredFiles, repositoryLayers } from '../cache-layers.js';
import { changedLines } from '../diff-lines.js';
import { narrowByExecution } from '../file-readers.js';
import type { ExecutionNarrowing } from '../narrowing.js';
import { KEPT_TEXTS, keptDigests, keptTexts } from '../kept-texts.js';
import { textAtRecording } from '../recorded-text.js';
import { ELSEWHERE_TEST, patchTo, type Walk } from './carry-contract.js';

/** Removes every text the walk's landings kept, as a cleared cache or a record laid before landings kept texts leaves it. */
export async function forgetKept(walk: Walk): Promise<void> {
  for (const directory of layeredFiles(repositoryLayers(walk.root, walk.cacheRoot), KEPT_TEXTS)) {
    await rm(directory, { recursive: true, force: true });
  }
  walk.actions.push({ action: 'forget kept texts' });
}

/** The test files `narrowedFromTree` says the change entered. */
export async function selectedFromTree(walk: Walk, next: string): Promise<readonly string[]> {
  const { entered } = await narrowedFromTree(walk, next);
  return entered.filter((test) => test !== ELSEWHERE_TEST).sort();
}

/**
 * What `variance select` reads for the change from HEAD to `next`, in-process.
 * It mirrors the CLI's `recordAgainst` in
 * `packages/cli/src/commands/resources.ts`, which hands `narrowByExecution`
 * the texts at the recording (`textAtRecording`) and the kept texts and their
 * digests (`keptTexts`, `keptDigests`). The one difference is the cache: the
 * CLI finds it from the checkout, and the walk names its own `cacheRoot`.
 */
export async function narrowedFromTree(walk: Walk, next: string): Promise<ExecutionNarrowing> {
  const diff = await patchTo(walk, next);
  const recorded = textAtRecording(walk.root, changedLines(diff).keys());
  // The source index the CLI reads, kept under the walk's own cache.
  const index = join(walk.cacheRoot, 'source-index.bin');
  await updateSourceIndex(walk.root, { index });
  const relations = relationsOfFiles((await readPublishedSources(index)).records);
  const narrowing = await narrowByExecution(walk.coverageFile, diff, {
    root: walk.root,
    relations,
    sourceAt: recorded,
    keptText: keptTexts(walk.root, walk.cacheRoot),
    keptDigests: keptDigests(walk.root, walk.cacheRoot),
  });
  walk.actions.push({ action: 'select from the tree', next, entered: narrowing.entered, incomplete: narrowing.incomplete, unfollowed: narrowing.unfollowed });
  return narrowing;
}
