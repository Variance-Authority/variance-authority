/** What the cases of one test file entered, read off its recording. */

// compass: variance-authority.reach

import { native } from './addon.js';
import type { NativeTestFileEntered } from './native-test-groups.js';

/**
 * What the cases of the test file `file` entered in the recording at
 * `recording`: how many modules, in which packages under `root`, and how many
 * cases stayed in one module or crossed into a second package. These are
 * facts, never a kind of test: a page opened or a process started is not in
 * the record, so nothing here names one.
 *
 * @returns `undefined` when no scanner that answers it loaded.
 */
export function testFileEntered(recording: string, root: string, file: string): NativeTestFileEntered | undefined {
  const scanner = native();
  return scanner?.testFileEntered?.(recording, root, file);
}
