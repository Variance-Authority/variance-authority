/** Folders made for the index, by the one rule in `native/src/cache_folder.rs`. */

// compass: variance-authority.reach.source-index

import { native, nativeRefusal } from './addon.js';

/**
 * Make `folder` for the index. Throws where it cannot be, and where the folder it may not make was deleted: `kept`, or
 * the index's own in an update the daemon started.
 */
export function makeCacheFolder(folder: string, kept?: string): void {
  const addon = native();
  if (addon === undefined) throw new Error(`the native addon did not load: ${nativeRefusal()}`);
  addon.makeCacheFolder(folder, kept);
}
