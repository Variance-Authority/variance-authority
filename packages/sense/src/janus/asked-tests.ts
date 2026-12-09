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
 * leaves them all out.
 */
export function askedTests(root: string, file: string, name: string | undefined, broken: ReadonlySet<string>): { tests: AskedTest[]; left: string[] } | ExtremeRefusal {
  if (name !== undefined) {
    const entered = enteredRegions(root, file, [name], broken)[0]!;
    return 'refused' in entered ? entered : { tests: [entered], left: [] };
  }
  const names = testNames(root, file);
  if ('refused' in names) return names;
  const tests: AskedTest[] = [];
  const left: string[] = [];
  enteredRegions(root, file, names, broken).forEach((entered, at) => {
    if ('refused' in entered) left.push(`${names[at]!}: ${entered.refused}`);
    else tests.push(entered);
  });
  return tests.length === 0 ? { refused: `no test of ${file} can be asked: ${left.join('; ')}` } : { tests, left };
}

/** The names of the tests the record holds for a test file, in every suite. */
function testNames(root: string, file: string): string[] | ExtremeRefusal {
  const place = checkoutPath(root, file);
  if ('outside' in place) return { refused: place.outside };
  const found = new Set<string>();
  for (const suite of recordedCaseNames(root)) {
    if ('cases' in suite) for (const each of suite.cases) if (each.file === place.path) found.add(each.name);
  }
  return found.size === 0 ? { refused: `the recording holds no test declared in ${file}` } : [...found];
}
