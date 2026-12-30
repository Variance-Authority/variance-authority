#!/usr/bin/env node
import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { closeSync, existsSync, openSync, realpathSync, writeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isCI } from 'ci-info';
import { messageOf } from './config-values.js';
import { EXIT_CLEAN, EXIT_OPERATOR, isOperatorError, type ExitCode } from './exit.js';
import { directCallLine } from './direct-call.js';
import { CLI_VERSION } from './version.js';
import { parseArgs, type Parsed } from './parse.js';
import { USAGE, helpFor } from './usage.js';
import { readerOf } from './reader.js';
import { skillLine } from './skill.js';
import { unbuiltOf } from './unbuilt.js';
import type { Streams } from './commands/configless.js';
import type { Handed, Running } from './commands/index-follow-ups.js';

/**
 * The program: one command in, one exit code out.
 *
 * What a command *means* — which ones exist, which flags each takes, and what a
 * reader who gets one wrong is shown — is in [`parse.ts`](./parse.ts). What is
 * left here is the part that touches the process: the two ways a failure can
 * print, and the guard that decides whether this file is being run or imported.
 * They change for different reasons, and only one of them is a statement about
 * the product.
 */

/**
 * Run one command and answer with an exit code.
 *
 * Every error that reaches here is either an {@link OperatorError} — a
 * distinguishable statement that the run could not happen as configured — or a
 * defect in this tool. The two print differently, because an operator reading
 * "cannot read the config file" should edit their config and an operator reading
 * a stack trace should file a bug, and a CLI that dresses the second up as the
 * first costs somebody an afternoon. One error looks like a defect and is not:
 * a module of the program's own that an interrupted build never wrote. That is
 * the operator's to fix by rebuilding one package, and `unbuiltOf` names which.
 */
export async function main(
  argv: readonly string[],
  streams: Streams,
): Promise<number> {
  let parsed: Parsed;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    streams.err(`${messageOf(error)}\n${skillLine()}`);
    return EXIT_OPERATOR;
  }

  if (parsed.command === 'version') {
    streams.out(`${CLI_VERSION}\n`);
    return EXIT_CLEAN;
  }

  if (parsed.command === 'help') {
    // The whole table only when no command was named. Help asked about one
    // command answers about that command — and either way this is what was
    // asked for, so it is exit 0 rather than the 2 a refusal would carry.
    streams.out(`${parsed.topic === undefined ? USAGE : helpFor(parsed.topic)}\n`);
    return EXIT_CLEAN;
  }

  try {
    // An agent's host calls this after every tool call, so it loads nothing else.
    if (parsed.command === 'hook') {
      const { runHook } = await import('./commands/hook.js');
      return await runHook(streams);
    }
    // Wraps a command rather than answering about a project, so its exit is that
    // command's, whatever it was, and nothing below has a say in it.
    if (parsed.command === 'job') {
      const { runJob } = await import('./commands/job.js');
      return await runJob(parsed, streams);
    }
    if (parsed.command === 'cargo') {
      const { runCargo } = await import('./commands/cargo.js');
      return await runCargo(parsed);
    }
    if (parsed.command === 'python') {
      const { runPython } = await import('./commands/python.js');
      return await runPython(parsed);
    }
    if (parsed.command === 'janus') {
      const { runJanus } = await import('./commands/janus.js');
      return await runJanus(parsed, streams);
    }
    if (parsed.command === 'proves') {
      const { runProves } = await import('./commands/proves.js');
      return await runProves(parsed, streams);
    }
    if (parsed.command === 'culprit') {
      const { runCulprit } = await import('./commands/culprit.js');
      return await runCulprit(parsed, streams);
    }
    if (parsed.command === 'trial') {
      const { runTrial } = await import('./commands/trial.js');
      return await runTrial(parsed, streams);
    }
    // Loaded here and not above: the version and the help answer without a
    // command, and every module a command needs is a module they would wait on.
    const [{ settleFollowUps }, { answerConfigless, constantAnswer, daemonAnswer, withoutConfig }] = await Promise.all([
      import('./commands/index-follow-ups.js'),
      import('./commands/configless.js'),
    ]);
    // A mistyped `--at-distance` is refused before the wait below, as the parser
    // once did. The selection library owns its spelling, so only a command given
    // the flag loads it.
    if ('atDistance' in parsed && parsed.atDistance !== undefined) {
      const { parseAtDistance } = await import('./commands/select-leg.js');
      parseAtDistance(parsed.atDistance);
    }
    // A walk the follow-ups could not make is told while they are settled, and the
    // command still answers: it exits as the operator's once it has.
    // A daemon's update makes the follow-ups too, so where one was asked its deadline is the whole wait.
    const current = await daemonAnswer(parsed, streams);
    const unwalked = current === undefined && await settleFollowUps(parsed, streams);
    const answered = (code: ExitCode): ExitCode => (unwalked && code === EXIT_CLEAN ? EXIT_OPERATOR : code);
    // What answers before a config is read, and why each of them may: see
    // `configless.ts`, which holds those reasons beside the `CONFIGLESS` list in
    // `usage.ts` that keeps `--config` off them. The guard also narrows: past it,
    // every command left in the union has a `--config` to load, and only then are
    // the modules that read one loaded. A mistyped question is refused here, by
    // `constantAnswer`, before a file is opened.
    const constant = await constantAnswer(parsed, streams, current === true ? { unseen: false } : {});
    if (constant !== undefined) return answered(constant);
    if (withoutConfig(parsed)) return answered(await answerConfigless(parsed, streams));
    const { dispatch } = await import('./dispatch.js');
    return answered(await dispatch(parsed, streams));
  } catch (error) {
    if (isOperatorError(error)) {
      streams.err(`${messageOf(error)}\n${skillLine()}`);
      return EXIT_OPERATOR;
    }
    const unbuilt = unbuiltOf(error);
    if (unbuilt !== undefined) {
      streams.err(`${unbuilt}\n${skillLine()}`);
      return EXIT_OPERATOR;
    }
    streams.err(
      `variance failed in a way it does not have a code for, which is a defect in the tool ` +
        `rather than a finding about your project:\n${stackOf(error)}\n`,
    );
    return EXIT_OPERATOR;
  }
}

function stackOf(error: unknown): string {
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

/**
 * Whether `entry` names this file, following links on both sides.
 *
 * A package manager installs a bin as a symlink — `node_modules/.bin/variance`
 * pointing here — so `process.argv[1]` is the link and `import.meta.url` is its
 * target. Compared as written they never match, and the guard below then skips
 * `main` and lets the process exit 0 without running: `variance run` reports
 * success having done nothing, which is the one result a gate must never invent.
 */
function isProgram(entry: string): boolean {
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

/**
 * Only when this file *is* the program.
 *
 * The guard is what lets `parseArgs` and `main` be imported by a test without the
 * import itself parsing `process.argv` and exiting the test runner.
 */
const entry = process.argv[1];
if (entry !== undefined && isProgram(entry)) {
  // Before the command runs, in this process and in each one it relaunches: a
  // process past its memory limit stops itself, as `memory-ceiling.ts` says.
  const { guardMemory } = await import('@variance-authority/sense/memory-ceiling');
  guardMemory(['variance', ...process.argv.slice(2)].join(' '));
  process.exitCode = await main(process.argv.slice(2), {
    ...readerOf(process.stdout),
    err: (text) => process.stderr.write(text),
    // A CI job ends with its last step and saves its cache after it, so there
    // nothing is left running: the step is the log, and the log is whole. It
    // waits on the process apart, as `--wait` does.
    ...(isCI ? {} : { detach: relaunch }),
    apart: rejoin,
    launch,
    // Only a run that waits on this process opened a channel to it.
    ...(process.send === undefined ? {} : { handBack }),
  });
  // A channel left open keeps this process alive after its answer.
  if (process.connected) process.disconnect?.();
  // After the answer and on stderr, so neither the answer nor the exit code changes;
  // not in CI, where nobody reads it and nobody would call the program another way.
  if (!isCI) process.stderr.write(directCallLine(process.argv.slice(2), process.env, process.cwd(), fileURLToPath(import.meta.url)));
}

/** This program again, as a process of its own, without the launcher's mark: nobody typed its command, so its log names no faster call. */
function again(argv: readonly string[], options: SpawnOptions): ChildProcess {
  const env = { ...process.env };
  delete env['npm_config_user_agent'];
  return spawn(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), ...argv], { ...options, env });
}

/** The native program beside this file with `argv`, which answers an index update without starting Node; this one where there is none. */
function launch(argv: readonly string[], options: SpawnOptions): ChildProcess {
  const program = fileURLToPath(new URL(process.platform === 'win32' ? 'variance.exe' : 'variance', import.meta.url));
  return existsSync(program) ? spawn(program, [...argv], options) : again(argv, options);
}

/**
 * This program again, as a process of its own that outlives this one, writing to
 * `log`. Only the program can hand this over, because only it knows what to run:
 * `main` called by a library has no process to relaunch, and does the work itself.
 */
function relaunch(argv: readonly string[], log: string): number | undefined {
  const out = openSync(log, 'w');
  try {
    const child = again(argv, { detached: true, stdio: ['ignore', out, out] });
    // A refused spawn has no id and reports it as an event: unheard, that event
    // ends this process before `index` makes the follow-ups itself.
    child.once('error', () => undefined);
    child.unref();
    return child.pid;
  } finally {
    closeSync(out);
  }
}

/**
 * This program again, as a process of its own that this one waits for. What it
 * makes comes back over a channel only this process reads; both its streams
 * are written to `log`, as a detached one's are, for a command that waits on it
 * meanwhile, and its stderr is passed on as it comes, for the person watching
 * this one. A signal that stops this process stops that one first, and this
 * one ends by the same signal once that one has ended.
 */
function rejoin(argv: readonly string[], log: string): Running | undefined {
  const written = openSync(log, 'w');
  const child = again(argv, { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  const { pid } = child;
  if (pid === undefined) {
    child.once('error', () => undefined);
    closeSync(written);
    return undefined;
  }
  // The signals that stop a run; declared here, because the program runs above any module constant.
  const stops: readonly NodeJS.Signals[] = ['SIGINT', 'SIGTERM'];
  let handed: Handed | undefined;
  let stopped: NodeJS.Signals | undefined;
  const stop = (signal: NodeJS.Signals): void => { stopped = signal; child.kill(signal); };
  for (const signal of stops) process.on(signal, stop);
  child.on('message', (message) => { handed = message as Handed; });
  child.stdout?.on('data', (chunk: Buffer) => { writeSync(written, chunk); });
  child.stderr?.on('data', (chunk: Buffer) => { process.stderr.write(chunk); writeSync(written, chunk); });
  const ended = new Promise<Awaited<Running['ended']>>((resolve, reject) => {
    child.once('error', (error) => { closeSync(written); reject(error); });
    child.once('close', (code, signal) => {
      closeSync(written);
      for (const each of stops) process.off(each, stop);
      if (stopped !== undefined) process.kill(process.pid, stopped);
      resolve({ ...(handed === undefined ? {} : { handed }), code, signal });
    });
  });
  return { pid, ended };
}

/** Hand the follow-ups back to the run waiting on this process, over the channel it opened. */
function handBack(handed: Handed): Promise<void> {
  return new Promise((resolve, reject) => {
    process.send?.(handed, (error: Error | null) => (error === null ? resolve() : reject(error)));
  });
}
