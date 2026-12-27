// compass: variance-authority.reach.source-index

import { native, nativeRefusal } from './addon.js';

/** What `variance index` makes from the index once it is written, for `variance ask` to answer from. */
export type FollowUp = 'codeMap' | 'journeys' | 'lexicon' | 'questions';

/** Whether an index run that could not write these exits 2. The native command asks the same rule, in `native/src/index_outcome.rs`. */
export function indexRunFailed(unwritten: readonly FollowUp[]): boolean {
  const addon = native();
  if (addon === undefined) throw new Error(`\`variance index\` needs the native addon, which did not load: ${nativeRefusal()}`);
  const left = (what: FollowUp): boolean => unwritten.includes(what);
  return addon.indexRunFailed({ codeMap: left('codeMap'), journeys: left('journeys'), lexicon: left('lexicon'), questions: left('questions') });
}
