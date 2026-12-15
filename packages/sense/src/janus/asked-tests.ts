// compass: variance-authority.reach
/** Which recorded tests of a test file one ask of `variance proves` judges, and the regions each entered. */

import { nearestOwning, type Block } from '../instrument/spliced.js';
import type { NativeJourneyCase } from '../native-journeys.js';
import { recordedCaseNames } from '../recorded-case-names.js';
import { enteredRegionKey, enteredRegions, matchingCutRows, refusalFor, type Asked, type Cut, type ExtremeRefusal } from './extreme.js';

/** An asked test, the regions it entered, and the files its recording probes. */
export type AskedTest = Exclude<ReturnType<typeof enteredRegions>['tests'][number], ExtremeRefusal>;

/**
 * The asked tests of `file`, spelled as the record spells it, with the regions
 * each entered: the one named, refused as `enteredRegions` refuses it, or every
 * test the recording holds for the file, a test it refuses left out with why,
 * and refused with each why when it leaves them all out.
 */
export function askedTests(root: string, file: string, name: string | undefined): { tests: AskedTest[]; left: string[]; unread: string[] } | ExtremeRefusal {
  let seen: ReadonlySet<string> | undefined;
  const held = () => seen ??= testsHeld(root, file);
  const names = name === undefined ? [...held()] : [name];
  const { tests: entered, unread } = enteredRegions(root, file, names, (asked) => held().has(asked));
  const refuse = refusalFor(unread);
  if (name !== undefined) {
    const test = entered[0]!;
    if ('refused' in test) return refuse(test.refused);
    return { tests: [test], left: [], unread };
  }
  if (names.length === 0) return refuse(unread.length === 0 ? `the recording holds no test declared in ${file}` : `no test of ${file} can be asked`);
  const tests: AskedTest[] = [];
  const left: string[] = [];
  entered.forEach((test, at) => {
    if ('refused' in test) left.push(`${names[at]!}: ${test.refused}`);
    else tests.push(test);
  });
  return tests.length === 0 ? refuse(`no test of ${file} can be asked: ${left.join('; ')}`) : { tests, left, unread };
}

/** The retained cases of a region, keyed by their recorded names. */
export interface Entering extends Asked {
  readonly tests: Map<string, NativeJourneyCase>;
}

/** Cases of the nearest owner the record can identify, alongside the cases that took the branch. */
export function reachingCondition(branch: Entering, cut: Cut, block: Block, entered: ReadonlyMap<string, Entering>): Entering['tests'] {
  const around = recordedConditionOwner(cut, block, (owner) => entered.get(enteredRegionKey(branch.mode, branch.region.file, owner.key, owner.row.digest)));
  return around === undefined ? branch.tests : new Map([...around.tests, ...branch.tests]);
}

/** The nearest enclosing region that the cut and the reading both identify. */
export function recordedConditionOwner<T>(cut: Cut, block: Block, read: (owner: Cut['rows'][number]) => T | undefined): T | undefined {
  const recorded = (at: Block): T | undefined => {
    const owner = cut.rowsByBlock.get(at);
    if (owner === undefined || matchingCutRows(cut, owner.key, owner.row.digest).exact.length !== 1) return undefined;
    return read(owner);
  };
  const owner = nearestOwning(block, (at) => at !== block && recorded(at) !== undefined, ({ owner }) => owner === undefined ? undefined : cut.blocks.get(owner));
  return owner === block ? undefined : recorded(owner);
}

/** The names of the tests the record holds for the test file `path`, in every suite. */
function testsHeld(root: string, path: string): ReadonlySet<string> {
  const held = new Set<string>();
  for (const suite of recordedCaseNames(root)) {
    if ('cases' in suite) for (const { file, name } of suite.cases) if (file === path) held.add(name);
  }
  return held;
}
