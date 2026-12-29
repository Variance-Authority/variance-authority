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

/**
 * Another leg of an answer `selectRecorded` gave for the hops `0-`, so every shard cuts the one reading the plan
 * made. Nothing where `answer` is not one.
 */
export function recutSelection(
  answer: string,
  leg: { readonly atDistance: string; readonly environment?: boolean; readonly partition?: boolean },
): string | undefined {
  const recut = native()?.recutSelection;
  if (recut === undefined) throw new Error(`selecting tests requires the Sense native addon: ${nativeRefusal() ?? 'it lacks `recutSelection`'}`);
  return recut(answer, leg.atDistance, leg.environment, leg.partition) ?? undefined;
}
