/// <depends path="../../../../cli/src/bin.ts" />
// compass: variance-authority.reach.crossings
/** The cases a walk's record names as its last run, read in-process and by the CLI. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { caseSectionsAt } from '../case-record.js';
import { BIN, cliEnv, indexedByCli, SUBJECT, type Walk } from './carry-contract.js';

/** The exact cases the record names as its last run. */
export async function lastCases(walk: Walk): Promise<readonly string[]> {
  // Defer the reader so the fault-injection harness installs its edit-reading mock before the landing loads.
  const { lastCaseRunOf } = await import('../case-last-run.js');
  return lastCaseRunOf(caseSectionsAt(walk.coverageFile))!.cases;
}

/** The same scope read by a fresh CLI process, including its before comparison. */
export async function lastCasesByCli(walk: Walk): Promise<readonly string[]> {
  await indexedByCli(walk);
  const { stdout } = await promisify(execFile)(process.execPath, [BIN, 'covering', '--file', SUBJECT, '--execution', walk.coverageFile, '--cases', 'last', '--format', 'json'], {
    cwd: walk.root, env: cliEnv(walk), maxBuffer: 64 * 1024 * 1024,
  });
  return (JSON.parse(stdout) as { readonly scope: { readonly tests: readonly string[] } }).scope.tests;
}
