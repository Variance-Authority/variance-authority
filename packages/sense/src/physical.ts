// compass: variance-authority.reach.source-scan

import { realpathSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

/**
 * `path` with its links resolved, through its nearest ancestor that exists
 * when it does not: a path not yet written, or one a sparse checkout leaves
 * out of the working tree, keeps its name under that ancestor, resolved.
 */
export function physical(path: string): string {
  try {
    // The native call, as `realPath` in `resolve.ts` makes: only it corrects case.
    return realpathSync.native(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : resolve(physical(parent), basename(path));
  }
}
