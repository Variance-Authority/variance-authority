// compass: variance-authority.reach
/**
 * `variance trial`: what selection would have done on pull requests that ran
 * every test.
 *
 * `select` computes the selection before the tests and writes it to a row.
 * `keep` adds what the tests did, from the record they left. `report` reads
 * rows and runs nothing. A selection that cannot be computed is a run of the
 * whole suite with its reason, and an outcome that cannot be read is said so:
 * neither is ever an empty list.
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { EXIT_CLEAN, OperatorError, type ExitCode } from '../exit.js';
import { headOf, pullRequestNumber } from '../share-lines.js';
import type { ParsedTrial } from '../trial-args.js';
import { CLI_VERSION } from '../version.js';
import type { Streams } from './configless.js';
import { gh, type Gh } from './gh.js';
import { jsonOf } from './select-json.js';
import { selectSuite } from './select-command.js';
import { namedSuite, ownRecord } from './suite-record.js';
import { trialLine, trialReport } from './trial-report.js';
import { trialArtifact, type TrialRow, type TrialSelection } from './trial-row.js';
import { downloadedRows, rowAt } from './trial-rows.js';

export async function runTrial(parsed: ParsedTrial, streams: Pick<Streams, 'out' | 'err'>, { cwd = process.cwd(), exec = gh, env = process.env }: { readonly cwd?: string; readonly exec?: Gh; readonly env?: NodeJS.ProcessEnv } = {}): Promise<ExitCode> {
  if (parsed.verb === 'report') {
    const root = repositoryRoot(cwd);
    const suite = (await namedSuite(root, parsed.suite)).name;
    if (suite === undefined) throw new OperatorError('`trial report` needs --suite: the suite the trial runs on');
    const { rows, notes } = await downloadedRows({ root, artifact: trialArtifact(suite), after: Date.now() - parsed.since, window: parsed.window }, exec);
    streams.out(trialReport(rows, notes));
    return EXIT_CLEAN;
  }
  const root = repositoryRoot(cwd);
  const at = resolve(cwd, parsed.row);
  if (parsed.verb === 'select') {
    const row = await selected(root, parsed.suite, env);
    await mkdir(dirname(at), { recursive: true });
    await writeFile(at, `${JSON.stringify(row)}\n`);
    return EXIT_CLEAN;
  }
  const row = await rowAt(at);
  const kept = { ...row, ...(await outcome(root, row, parsed.exitCode)) };
  await writeFile(at, `${JSON.stringify(kept)}\n`);
  streams.out(`${trialLine(kept)}\n`);
  return EXIT_CLEAN;
}

/** The row before the tests: the selection as the runner would have asked for it. */
async function selected(root: string, asked: string | undefined, env: NodeJS.ProcessEnv): Promise<TrialRow> {
  wholeSelection(env);
  const { name: suite } = await namedSuite(root, asked);
  // Before the selection is computed, so no test the record says ran since can be of an earlier run.
  const row = {
    format: 1 as const, version: CLI_VERSION, suite, pull: await pullRequestNumber(env), head: await headOf(root),
    at: new Date().toISOString(),
  };
  try {
    const { reading } = await selectSuite({ root, ...(suite === undefined ? {} : { suite }) });
    return { ...row, selection: jsonOf(reading) as TrialSelection };
  } catch (error) {
    return { ...row, refused: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Refuses an environment that makes a runner run less than the selection a
 * row holds: a failure in a test cut that way would be counted as one selection
 * runs, and the report would say selection misses less than it does.
 */
function wholeSelection(env: NodeJS.ProcessEnv): void {
  const narrowed = [['VARIANCE_AUTHORITY_GRAIN', 'file'], ['VARIANCE_AUTHORITY_AT_DISTANCE', undefined], ['VARIANCE_AUTHORITY_BUDGET', '']] as const;
  for (const [name, whole] of narrowed) {
    const value = env[name];
    if (value !== undefined && value !== whole) throw new OperatorError(`${name}=${value} runs less than the test files selection chooses, and a trial counts whole files: unset it for the trial`);
  }
}

/** What this checkout's record says ran after the selection was computed. */
async function outcome(root: string, { suite, at }: TrialRow, exitCode: number): Promise<Pick<TrialRow, 'ran' | 'failed' | 'unread'>> {
  const { recordedSince } = await import('@variance-authority/sense/recorded');
  try {
    const { ran, failed } = await recordedSince(await ownRecord(root, suite), await headOf(root), Date.parse(at));
    if (ran.size === 0) return { unread: 'the tests left no record of this run' };
    if (exitCode !== 0 && failed.length === 0) return { unread: `the test command ended with exit code ${exitCode} and the record names no test that failed` };
    return { ran: Object.fromEntries(ran), failed: failed.map(({ file, cases }) => ({ file, cases })) };
  } catch (error) {
    return { unread: error instanceof Error ? error.message : String(error) };
  }
}
