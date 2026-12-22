import { relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

export function replayResults(suite, { testResults }) {
  if (!Array.isArray(testResults)) throw new Error(`${suite}: Vitest did not report replay results`);
  return testResults;
}

export function incompleteReplays(root, files, reports) {
  const byFile = Map.groupBy(reports, (test) => test.name);
  return [...files].flatMap((file) => {
    const name = relative(root, file);
    const fileReports = byFile.get(file);
    if (fileReports === undefined) return [`${name} (did not run)`];
    if (fileReports.some((test) => test.status !== 'passed' || !test.assertionResults?.length
      || test.assertionResults.some((assertion) => assertion.status !== 'passed'))) {
      return [`${name} (has missing or non-passing assertions)`];
    }
    return [];
  });
}

/** The exported cases no test in these reports said it was running, through `replaying`. */
export function leftOut(cases, reports) {
  const replayed = reports.flatMap((test) => test.assertionResults.flatMap(({ meta }) => meta.replayed ?? []));
  return cases.filter((row) => !replayed.some((one) => isDeepStrictEqual(one, row)));
}
