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

/**
 * What a plan exports and its own replays leave out, one message for each case file.
 * A case counts as run when a test of the plan's replays passed it to `replaying`; another plan's replay does not count.
 */
export function leftOut({ path, replays, exported }, reports) {
  const replayed = reports.filter((test) => replays.includes(test.name))
    .flatMap((test) => test.assertionResults.flatMap(({ meta }) => meta.replayed ?? []));
  return exported.flatMap(({ file, cases }) => {
    const missed = cases.filter((row) => !replayed.some((one) => isDeepStrictEqual(one, row)));
    if (missed.length === 0) return [];
    return [[`${path}: no replay ran ${missed.length} of the cases in ${file}:`, ...missed.map((row) => `  ${JSON.stringify(row)}`)].join('\n')];
  });
}
