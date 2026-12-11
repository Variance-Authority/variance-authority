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

/** Each running process's parent, read now. */
function parents(): Map<number, number> {
  const listed = spawnSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' }).stdout ?? '';
  const parent = new Map<number, number>();
  for (const line of listed.split('\n')) {
    const [own, of] = line.trim().split(/\s+/).map(Number);
    if (own !== undefined && of !== undefined && !Number.isNaN(own) && !Number.isNaN(of)) parent.set(own, of);
  }
  return parent;
}

/**
 * Send `signal` to the child's whole group, and to every process descended from it: a test runner's workers outlive a signal to the runner alone, and a server that leads a group of its own, as Playwright starts one, outlives a signal to the group.
 * A process is handed to another parent once its own ends, so the descendants found are kept in `known` and read before a signal can end the processes that link them to the run. One kept is signalled only while it still runs under a process of the run's or was handed to the first process, so a number reused by another program is left alone.
 * Once the program has ended, nothing new can be found from it, so with nothing kept the processes are not read.
 */
function signalled(child: ChildProcess, signal: NodeJS.Signals, known: Set<number>, ended = false): void {
  if (child.pid === undefined) {
    child.kill(signal);
    return;
  }
  if (!ended || known.size > 0) {
    const parent = parents();
    const ours = new Set([child.pid]);
    // A kept one still running under a process of the run's, or handed to the first process, is still the run's.
    for (const each of known) {
      const of = parent.get(each);
      if (of !== undefined && (of === 1 || of === child.pid || known.has(of))) ours.add(each);
    }
    // Grow from the program and the kept ones still running, by parent, until nothing new is reached.
    for (let grew = true; grew; ) {
      grew = false;
      for (const [own, of] of parent) {
        if (ours.has(own) || !ours.has(of)) continue;
        ours.add(own);
        grew = true;
      }
    }
    known.clear();
    for (const each of ours) if (each !== child.pid) known.add(each);
  }
  sent(-child.pid, signal);
  for (const each of known) sent(each, signal);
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
    const known = new Set<number>();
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
      signalled(child, 'SIGKILL', known, true);
      resolve(code ?? 128 + (signal === null ? 0 : constants.signals[signal]));
    });
  });
}
