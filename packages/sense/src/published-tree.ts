/**
 * The source tree drawn from the published source index, brought up to date
 * as every reader of it is, with the chain opened once for both.
 */

// compass: variance-authority.reach.source-index

import { publishedThrough, type PublishedSourcesOptions } from './published.js';
import { sourceIndexWrittenIn } from './source-index-copy.js';
import type { SourceIndexState } from './source-index-file.js';
import { SOURCE_INDEX_VERSION } from './source-index-format.js';
import { sourceTreeOf, type SourceTree } from './source-tree.js';

/** The tree one published generation draws, and the state it was read in. */
export interface PublishedTree {
  /** The index file that was read. */
  readonly path: string;
  /** Whether it was whole, absent, or readable only up to a bad segment or one of another format version. */
  readonly state: SourceIndexState;
  /** The format version the unread segment names, when `state` is `other-version`. */
  readonly written?: number;
  /** The tree, when `state` is `published`. */
  readonly tree?: SourceTree;
}

/**
 * The tree the source index under `root` draws, published first where it is
 * missing, damaged or of another format version, as `options` say. No record
 * crosses to JavaScript.
 */
export function publishedTree(root: string, options: PublishedSourcesOptions): Promise<PublishedTree> {
  return publishedThrough(root, options, async (path) => {
    // What fails before the addon reads the index (the addon not loading, the
    // config naming no tsconfig) is thrown as itself: only the read is the index's.
    const reading = sourceTreeOf(root, path);
    let tree: SourceTree | null;
    try {
      tree = await reading;
    } catch {
      // A segment that does not open is another release's, or damage, as a whole read tells them apart.
      const written = await sourceIndexWrittenIn(path);
      return written === undefined || written === SOURCE_INDEX_VERSION ? { path, state: 'damaged' } : { path, state: 'other-version', written };
    }
    const state = tree?.indexState() ?? 'missing';
    return state === 'published' && tree !== null ? { path, state, tree } : { path, state };
  });
}
