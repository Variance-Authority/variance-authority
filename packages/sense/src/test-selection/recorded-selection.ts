/** The tests a change leaves out of a recorded suite, answered by the addon. */

// compass: variance-authority.reach

import { native, nativeRefusal } from '../addon.js';
import type { SelectionAsked } from '../native-selection.js';

export type { SelectionAsked } from '../native-selection.js';

/** The selection as JSON and its notes, or `undefined` where the record cannot be read natively. */
export function selectRecorded(asked: SelectionAsked): { readonly answer: string; readonly notes: string } | undefined {
  const answer = native()?.selectRecorded;
  if (answer === undefined) throw new Error(`selecting tests requires the Sense native addon: ${nativeRefusal() ?? 'it lacks `selectRecorded`'}`);
  return answer(asked) ?? undefined;
}
