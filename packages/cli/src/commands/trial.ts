// compass: variance-authority.reach
/**
 * `variance trial`: what selection would have done on pull requests that ran
 * every test.
 *
 * `run` wraps the test command. Where the run asks for a selection, it computes
 * the one the runner would have made, runs the command with none asked for, and
 * keeps both in a row. `report` reads rows and runs nothing. What goes wrong in
 * the trial is said and never stops the tests: the exit is the command's own.
 */

import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import type { AskedEnvironment } from '@variance-authority/sense/selection-run';
import { messageOf } from '../config-values.js';
import { EXIT_CLEAN, OperatorError } from '../exit.js';
import { outputLine } from '../host-run.js';
import { headOf, pullRequestNumber } from '../share-lines.js';
import type { ParsedTrial, ParsedTrialRun } from '../trial-args.js';
import { CLI_VERSION } from '../version.js';
import type { Streams } from './configless.js';
import { gh, type Gh } from './gh.js';
import { jsonOf } from './select-json.js';
import { selectSuite } from './select-command.js';
import { namedSuite, ownRecord } from './suite-record.js';
import { trialLine, trialReport, uncountedLine } from './trial-report.js';
import { SINCE, outcomeOf, trialArtifact, uncounted, type TrialOutcome, type TrialRow, type TrialSelection, type TrialStart } from './trial-row.js';
import { downloadedRows } from './trial-rows.js';

export async function runTrial(parsed: ParsedTrial, streams: Pick<Streams, 'out' | 'err'>, { cwd = process.cwd(), exec = gh, env = process.env }: { readonly cwd?: string; readonly exec?: Gh; readonly env?: NodeJS.ProcessEnv } = {}): Promise<number> {
  if (parsed.verb === 'run') return await wrapped(parsed, streams, cwd, env);
  const root = repositoryRoot(cwd);
  const suite = (await namedSuite(root, parsed.suite)).name;
  if (suite === undefined) throw new OperatorError('`trial report` needs --suite: the suite the trial runs on');
  const { rows, notes } = await downloadedRows({ root, artifact: trialArtifact(suite), after: Date.now() - parsed.since, window: parsed.window }, exec);
  streams.out(trialReport(rows, notes));
  return EXIT_CLEAN;
}

/** Runs the command with every test asked for, and counts the run where a selection was asked. */
async function wrapped({ run, suite }: ParsedTrialRun, { err }: Pick<Streams, 'err'>, cwd: string, env: NodeJS.ProcessEnv): Promise<number> {
  const start = await attempted(async () => {
    const { askedOf } = await import('@variance-authority/sense/selection-run');
    const request = askedOf(env);
    return uncounted(request, env) ?? await selected(cwd, suite, request!, env);
  });
  const { started } = await import('@variance-authority/sense/job-record');
  // Unset, a runner selects nothing and runs every test.
  const { [SINCE]: asked, ...whole } = env;
  const exit = await started(run[0]!, run.slice(1), cwd, whole);
  if (exit === undefined) throw new OperatorError(`\`${run[0]!}\` could not be started: no such command`);
  const kept = typeof start === 'string' ? start : await attempted(() => finished(cwd, start, exit, env));
  const line = oneLine(typeof kept === 'string' ? uncountedLine(kept) : trialLine(kept));
  err(`${line}\n`);
  // A run that asked for no selection is no part of the trial, so a push to the mainline says nothing to its workflow.
  const lost = asked === undefined ? undefined : await attempted(() => written(env, { 'trial-line': line }));
  if (lost !== undefined) err(`The trial's line could not be handed to the workflow: ${oneLine(lost)}\n`);
  return exit;
}

/** What `step` answers, or why it could not: the trial never fails the tests it wraps. */
async function attempted<Answer>(step: () => Promise<Answer>): Promise<Answer | string> {
  try {
    return await step();
  } catch (error) {
    return messageOf(error);
  }
}

/** `$GITHUB_OUTPUT` is read line by line, so a line break in a file's name or an error would write an output of its own. */
const oneLine = (text: string): string => text.replaceAll(/\s*[\r\n]+\s*/gu, ' ');

/** The file a workflow reads a step's outputs from, and undefined outside one. */
const outputsOf = (env: NodeJS.ProcessEnv): string | undefined => env['GITHUB_OUTPUT'] || undefined;

async function written(env: NodeJS.ProcessEnv, outputs: Readonly<Record<string, string>>): Promise<void> {
  const file = outputsOf(env);
  if (file === undefined) return;
  await appendFile(file, Object.entries(outputs).map(([name, value]) => `${outputLine(name, value)}\n`).join(''));
}

/** The row before the tests: the selection as the runner would have asked for it. */
async function selected(cwd: string, named: string | undefined, asked: AskedEnvironment, env: NodeJS.ProcessEnv): Promise<TrialStart> {
  const root = repositoryRoot(cwd);
  const { name: suite } = await namedSuite(root, named);
  if (suite === undefined) throw new OperatorError('`trial run` needs --suite: the suite the command runs');
  // Before the selection is computed, so no test the record says ran since can be of an earlier run.
  const row = {
    format: 1 as const, version: CLI_VERSION, suite, pull: await pullRequestNumber(env), head: await headOf(root),
    at: new Date().toISOString(),
  };
  try {
    const { reading } = await selectSuite({ ...asked, root, suite });
    return { ...row, selection: jsonOf(reading) as TrialSelection };
  } catch (error) {
    return { ...row, refused: messageOf(error) };
  }
}

/** The whole row, kept in a file where a workflow is told of it. */
async function finished(cwd: string, start: TrialStart, exit: number, env: NodeJS.ProcessEnv): Promise<TrialRow> {
  const row = { ...start, ...(await outcome(repositoryRoot(cwd), start, exit)) };
  if (outputsOf(env) === undefined) return row;
  const name = trialArtifact(start.suite);
  const dir = env['RUNNER_TEMP'] ?? tmpdir();
  const at = join(dir, `${name}.json`);
  await mkdir(dir, { recursive: true });
  await writeFile(at, `${JSON.stringify(row)}\n`);
  await written(env, { trial: at, 'trial-artifact': name });
  return row;
}

/** What this checkout's record says ran after the selection was computed. */
async function outcome(root: string, { suite, at }: TrialStart, exit: number): Promise<TrialOutcome> {
  const { recordedSince } = await import('@variance-authority/sense/recorded');
  try {
    return outcomeOf(await recordedSince(await ownRecord(root, suite), await headOf(root), Date.parse(at)), exit);
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
