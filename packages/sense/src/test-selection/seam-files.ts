/**
 * What a runner's seam names the files it writes in the project for one run,
 * and which files are its own by those names. The seam writes them
 * (`selection-run.ts`), and the daemon leaves them out of what moved.
 */

// compass: variance-authority.reach

import { readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

/** The folder, beside the runner's configuration, that a run keeps its modules in. */
export const SEAM_FOLDER = '.variance-authority';
/** What every module a seam writes is named after, whichever runner wrote it. */
export const SEAM_MODULE = 'test-selection-';
export const IGNORE_FILE = '.gitignore';
/** The first line of the seam's own ignore file, which every release writes alike. */
export const IGNORE_HEADER = '# Written by @variance-authority/sense for the run in progress.\n';

/**
 * Whether a seam wrote `path`, relative to `root`, for a run, and nothing of the
 * project's is told with it. Every run writes these before it asks what changed.
 * A folder that is gone may have held a file of the project, so it is not the run's.
 */
export function writtenByRun(root: string, path: string): boolean {
  const own = (file: string): boolean => {
    const name = basename(file);
    return name.startsWith(SEAM_MODULE) || (name === IGNORE_FILE && isOwnIgnore(file));
  };
  const file = join(root, path);
  if (basename(path) === SEAM_FOLDER) {
    try {
      return readdirSync(file).every((entry) => own(join(file, entry)));
    } catch {
      return false;
    }
  }
  return basename(dirname(path)) === SEAM_FOLDER && own(file);
}

/** Whether `file` is an ignore file a seam wrote, and not one of the project's. */
export function isOwnIgnore(file: string): boolean {
  try {
    return readFileSync(file, 'utf8').startsWith(IGNORE_HEADER);
  } catch {
    return false;
  }
}
