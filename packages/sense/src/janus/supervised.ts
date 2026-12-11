// compass: variance-authority.reach
/**
 * Run a program under a deadline: the program leads its own process group, and
 * stopping it stops that group and every process descended from it, a server
 * that leads a group of its own included, so nothing it started outlives this
 * process.
 *
 * `started` answers a program that runs as long as it runs; a run that must be
 * ended when it has not answered in time is this module's.
 */

import { spawn, spawnSync, type ChildProcess, type StdioOptions } from 'node:child_process';
import { constants } from 'node:os';

/** How long a program stopped at its deadline has to end before it is killed. */
const GRACE = 5_000;

/** How many milliseconds a program may run, and what is told when it is stopped for running longer, or sooner once `signal` aborts. */
export interface Deadline {
  readonly after: number;
  readonly stopped: () => void;
  readonly signal?: AbortSignal;
}

/** Send `signal` to `pid`, negative for its whole group; one gone, or one this process may not signal (macOS answers so for a group of exited members alone), has nothing left to stop. */
function sent(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(pid, signal);
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code !== 'ESRCH' && code !== 'EPERM') throw error;
  }
}

/** A running process: its parent, its group, and when it started, which tells it apart from a later one given the same number. */
export interface Listed {
  readonly of: number;
  readonly group: number;
  readonly since: string;
}

/** Every running process, read now. */
function listed(): Map<number, Listed> {
  const out = spawnSync('ps', ['-A', '-o', 'pid=,ppid=,pgid=,lstart='], { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } }).stdout ?? '';
  const all = new Map<number, Listed>();
  for (const line of out.split('\n')) {
    const [, own, of, group, since] = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*\S)/.exec(line) ?? [];
    if (own !== undefined && of !== undefined && group !== undefined && since !== undefined) all.set(Number(own), { of: Number(of), group: Number(group), since });
  }
  return all;
}

/**
 * Every process in `all` descended from `root`, when there is one, or from one `kept` whose number still runs a process that started when the kept one did, with when each started: a number reused by another program is not the kept one.
 */
export function descendants(all: ReadonlyMap<number, Listed>, root: number | undefined, kept: ReadonlyMap<number, string>): Map<number, string> {
  const ours = new Set(root === undefined ? [] : [root]);
  for (const [each, since] of kept) if (all.get(each)?.since === since) ours.add(each);
  // Grow by parent until nothing new is reached.
  for (let grew = true; grew; ) {
    grew = false;
    for (const [own, { of }] of all) {
      if (ours.has(own) || !ours.has(of)) continue;
      ours.add(own);
      grew = true;
    }
  }
  if (root !== undefined) ours.delete(root);
  return new Map([...ours].map((each) => [each, all.get(each)!.since]));
}

/**
 * Send `signal` to the child's whole group, and kill every process descended from it outside the group: a test runner's workers outlive a signal to the runner alone, and a server that leads a group of its own, as Playwright starts one, outlives a signal to the group.
 * One asked to stop is left to the program, which stops its own server as it ends; only a kill reaches a descendant outside the group, as the program can then stop nothing.
 * A process is handed to another parent once its own ends, so the descendants found are kept in `known` with when each started, read before a signal can end the processes that link them to the run. One kept is signalled only while a process of its number still runs that started when it did, so a number reused by another program is left alone.
 * Once the program has ended, nothing new can be found from it, so with nothing kept the processes are not read.
 */
function signalled(child: ChildProcess, signal: NodeJS.Signals, known: Map<number, string>): void {
  if (child.pid === undefined) {
    child.kill(signal);
    return;
  }
  const ended = child.exitCode !== null || child.signalCode !== null;
  let outside: number[] = [];
  if (!ended || known.size > 0) {
    const all = listed();
    // A read that failed says nothing: what was found before is kept for a later read, and none of it is killed unconfirmed. An ended program's number may be another's now.
    if (all.size > 0) {
      const found = descendants(all, ended ? undefined : child.pid, known);
      known.clear();
      for (const [each, since] of found) known.set(each, since);
      outside = [...known.keys()].filter((each) => all.get(each)!.group !== child.pid);
    }
  }
  sent(-child.pid, signal);
  if (signal === 'SIGKILL') for (const each of outside) sent(each, signal);
}

/**
 * The exit of `program` as `started` states it, undefined when there is no such program. `env` is its whole environment and `stdio` is where its streams go.
 * Past `deadline`, or once its signal aborts, the program and every process it started are asked to stop, `stopped` is told, and they are killed when they have not after a grace.
 * There are no process groups on Windows, so a run there is refused.
 */
export function supervised(program: string, args: readonly string[], cwd: string, env: NodeJS.ProcessEnv, stdio: StdioOptions, deadline: Deadline): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      reject(new Error('a run under a deadline needs process groups, which Windows has not'));
      return;
    }
    const child = spawn(program, args, { cwd, stdio, detached: true, env });
    const known = new Map<number, string>();
    const timers: NodeJS.Timeout[] = [];
    // A detached group does not hear the terminal's signals, so this process kills it before it ends on one, and if it exits first: nothing it started outlives it.
    const forwarded = (signal: NodeJS.Signals): void => {
      released();
      leaving();
      process.kill(process.pid, signal);
    };
    const leaving = (): void => signalled(child, 'SIGKILL', known);
    const released = (): void => {
      process.off('SIGINT', forwarded);
      process.off('SIGTERM', forwarded);
      process.off('exit', leaving);
    };
    process.on('SIGINT', forwarded);
    process.on('SIGTERM', forwarded);
    process.on('exit', leaving);
    // A deadline that names a run that never answered, not a wait for one to settle: the run's close is the signal, and these only stop it.
    let ended = false;
    const stop = (): void => {
      if (ended) return;
      ended = true;
      deadline.stopped();
      signalled(child, 'SIGTERM', known);
      timers.push(setTimeout(() => signalled(child, 'SIGKILL', known), GRACE));
    };
    timers.push(setTimeout(stop, deadline.after));
    deadline.signal?.addEventListener('abort', stop, { once: true });
    if (deadline.signal?.aborted === true) stop();
    const settled = (): void => {
      timers.forEach(clearTimeout);
      deadline.signal?.removeEventListener('abort', stop);
      released();
    };
    child.on('error', (error: NodeJS.ErrnoException) => {
      settled();
      if (error.code === 'ENOENT') resolve(undefined);
      else reject(error);
    });
    child.on('close', (code, signal) => {
      settled();
      // What the run started and left behind goes with it: once the program has ended, only the descendants found while it ran still lead back to it.
      signalled(child, 'SIGKILL', known);
      resolve(code ?? 128 + (signal === null ? 0 : constants.signals[signal]));
    });
  });
}
