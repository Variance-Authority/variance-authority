// compass: variance-authority.reach
/** Which recorded tests of a test file one ask of `variance proves` judges, and the regions each entered. */

import { nearestOwning, type Block } from '../instrument/spliced.js';
import type { NativeJourneyCase } from '../native-journeys.js';
import { recordedCaseNames } from '../recorded-case-names.js';
import { enteredRegionKey, enteredRegions, matchingCutRows, type Asked, type Cut, type ExtremeRefusal } from './extreme.js';

/** An asked test, the regions it entered, and the files its recording probes. */
export type AskedTest = Exclude<ReturnType<typeof enteredRegions>[number], ExtremeRefusal>;

/**
 * The asked tests of `file`, spelled as the record spells it, with the regions
 * each entered: the one named, refused as `enteredRegions` refuses it, or every
 * test the recording holds for the file, a test it refuses left out with why,
 * and refused with each why when it leaves them all out.
 */
export function askedTests(root: string, file: string, name: string | undefined): { tests: AskedTest[]; left: string[] } | ExtremeRefusal {
  if (name !== undefined) {
    const entered = enteredRegions(root, file, [name])[0]!;
    return 'refused' in entered ? entered : { tests: [entered], left: [] };
  }
  const names = [...testsHeld(root, file)];
  if (names.length === 0) return { refused: `the recording holds no test declared in ${file}` };
  const tests: AskedTest[] = [];
  const left: string[] = [];
  enteredRegions(root, file, names).forEach((entered, at) => {
    if ('refused' in entered) left.push(`${names[at]!}: ${entered.refused}`);
    else tests.push(entered);
  });
  return tests.length === 0 ? { refused: `no test of ${file} can be asked: ${left.join('; ')}` } : { tests, left };
}

/** The retained cases of a region, keyed by their recorded names. */
export interface Entering extends Asked {
  readonly tests: Map<string, NativeJourneyCase>;
}

/** Cases of the nearest owner the record can identify, alongside the cases that took the branch. */
export function reachingCondition(branch: Entering, cut: Cut, block: Block, entered: ReadonlyMap<string, Entering>): Entering['tests'] {
  const recorded = (at: Block): Entering | undefined => {
    const owner = cut.rowsByBlock.get(at);
    if (owner === undefined || matchingCutRows(cut, owner.key, owner.row.digest).exact.length !== 1) return undefined;
    return entered.get(enteredRegionKey(branch.mode, branch.region.file, owner.key, owner.row.digest));
  };
  const owner = nearestOwning(block, (at) => at !== block && recorded(at) !== undefined, ({ owner }) => owner === undefined ? undefined : cut.blocks.get(owner));
  const around = owner === block ? undefined : recorded(owner);
  return around === undefined ? branch.tests : new Map([...around.tests, ...branch.tests]);
}

/** The names of the tests the record holds for the test file `path`, in every suite. */
function testsHeld(root: string, path: string): ReadonlySet<string> {
  const held = new Set<string>();
  for (const suite of recordedCaseNames(root)) {
    if ('cases' in suite) for (const { file, name } of suite.cases) if (file === path) held.add(name);
  }
  return held;
}
