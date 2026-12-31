/** The tests a change leaves out of a recorded suite, answered by the addon. */

// compass: variance-authority.reach

import { native, nativeRefusal } from '../addon.js';
import type { DistanceBounds, SelectionAnswered, SelectionAsked } from '../native-selection.js';
import type { LineRange } from './diff-lines.js';
import { ignoreExpressions } from './route.js';
import { declaredSuites, onlySuite } from './suites.js';

/** Whether the named file needs journey conversion and whether the native reader accepts its request. */
export function selectionJourneyConversion(
  file: string,
  patch: string | undefined,
  since: boolean,
  atDistance: boolean,
): { readonly needed: boolean; readonly refused?: string } {
  const conversion = native()?.selectionJourneyConversion;
  if (conversion === undefined) throw new Error(`selecting tests requires the Sense native addon: ${nativeRefusal() ?? 'it lacks `selectionJourneyConversion`'}`);
  return conversion(file, patch, since, atDistance);
}

/** `undefined` where the record cannot be read natively. */
export function selectRecorded(asked: SelectionAsked): SelectionAnswered | undefined {
  const answer = native()?.selectRecorded;
  if (answer === undefined) throw new Error(`selecting tests requires the Sense native addon: ${nativeRefusal() ?? 'it lacks `selectRecorded`'}`);
  const suites = declaredSuites(asked.root);
  const suite = asked.suite ?? onlySuite(suites);
  const ignore = suites?.find((one) => one.name === suite)?.ignore;
  return answer(ignore === undefined ? asked : { ...asked, ignoreExpressions: ignoreExpressions(ignore) }) ?? undefined;
}

/** The selected lines to read from the case index, where the answer has one recorded text. */
export function enteredSelectionLines(answer: string): ReadonlyMap<string, readonly LineRange[]> | undefined {
  const entered = native()?.enteredSelectionLines;
  if (entered === undefined) throw new Error(`selecting tests requires the Sense native addon: ${nativeRefusal() ?? 'it lacks `enteredSelectionLines`'}`);
  const files = entered(answer);
  return files === null ? undefined : new Map(files.map(({ file, ranges }) => [file, ranges]));
}

/**
 * Another leg of an answer `selectRecorded` gave for the hops `0-`, so every shard cuts the one reading the plan
 * made. Nothing where `answer` is not one.
 */
export function recutSelection(
  answer: string,
  leg: { readonly atDistance: string | DistanceBounds; readonly environment?: boolean; readonly partition?: boolean },
): string | undefined {
  const recut = native()?.recutSelection;
  if (recut === undefined) throw new Error(`selecting tests requires the Sense native addon: ${nativeRefusal() ?? 'it lacks `recutSelection`'}`);
  return recut(answer, leg.atDistance, leg.environment, leg.partition) ?? undefined;
}
