// compass: variance-authority.reach
/** Which recorded tests of a test file one ask of `variance proves` judges, and the regions each entered. */

import { checkoutPath } from '../checkout-path.js';
import { recordedCaseNames } from '../recorded-case-names.js';
import { enteredRegions, type ExtremeRefusal } from './extreme.js';

/** An asked test, the regions it entered, and the files its recording probes. */
export type AskedTest = Exclude<ReturnType<typeof enteredRegions>[number], ExtremeRefusal>;

/**
 * The asked tests with the regions each entered: the one named, refused as
 * `enteredRegions` refuses it, or every test the recording holds for the file,
 * a test it refuses left out with why, and refused with each why when it
 * leaves them all out. `shared` is each name the record holds for more than one
 * case of the file: two tests of one name, or a test two projects run.
 */
export function askedTests(root: string, file: string, name: string | undefined, broken: ReadonlySet<string>): { tests: AskedTest[]; left: string[]; shared: ReadonlySet<string> } | ExtremeRefusal {
  const place = checkoutPath(root, file);
  if ('outside' in place) return { refused: place.outside };
  const held = casesHeld(root, place.path);
  const shared = new Set([...held].flatMap(([each, cases]) => (cases > 1 ? [each] : [])));
  if (name !== undefined) {
    const entered = enteredRegions(root, file, [name], broken)[0]!;
    return 'refused' in entered ? entered : { tests: [entered], left: [], shared };
  }
  if (held.size === 0) return { refused: `the recording holds no test declared in ${file}` };
  const names = [...held.keys()];
  const tests: AskedTest[] = [];
  const left: string[] = [];
  enteredRegions(root, file, names, broken).forEach((entered, at) => {
    if ('refused' in entered) left.push(`${names[at]!}: ${entered.refused}`);
    else tests.push(entered);
  });
  return tests.length === 0 ? { refused: `no test of ${file} can be asked: ${left.join('; ')}` } : { tests, left, shared };
}

/** The names of the tests the record holds for the test file at `path`, in every suite, and how many cases hold each. */
function casesHeld(root: string, path: string): ReadonlyMap<string, number> {
  const held = new Map<string, number>();
  for (const suite of recordedCaseNames(root)) {
    if ('cases' in suite) for (const { file, name } of suite.cases) if (file === path) held.set(name, (held.get(name) ?? 0) + 1);
  }
  return held;
}
