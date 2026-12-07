// compass: variance-authority.reach
/**
 * Run a program under a deadline: the program leads its own process group, so
 * stopping it stops what it started, and nothing it started outlives this process.
 *
 * `started` answers a program that runs as long as it runs; a run that must be
 * ended when it has not answered in time is this module's.
 */

import { spawn, type ChildProcess, type StdioOptions } from 'node:child_process';
import { constants } from 'node:os';

/** How long a program stopped at its deadline has to end before it is killed. */
const GRACE = 5_000;

/** How many milliseconds a program may run, and what is told when it is stopped for running longer, or sooner once `signal` aborts. */
export interface Deadline {
  readonly after: number;
  readonly stopped: () => void;
  readonly signal?: AbortSignal;
}

/** Send `signal` to the child's whole group: a test runner's workers outlive a signal to the runner alone. */
function signalled(child: ChildProcess, signal: NodeJS.Signals): void {
  if (child.pid === undefined) {
    child.kill(signal);
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch (error) {
    // No such group, or one this process may not signal (macOS answers so when only exited members are left): nothing of the run's is left to stop.
    const { code } = error as NodeJS.ErrnoException;
    if (code !== 'ESRCH' && code !== 'EPERM') throw error;
  }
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
    const timers: NodeJS.Timeout[] = [];
    // A detached group does not hear the terminal's signals, so this process kills it before it ends on one, and if it exits first: nothing it started outlives it.
    const forwarded = (signal: NodeJS.Signals): void => {
      released();
      leaving();
      process.kill(process.pid, signal);
    };
    const leaving = (): void => signalled(child, 'SIGKILL');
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
      signalled(child, 'SIGTERM');
      timers.push(setTimeout(() => signalled(child, 'SIGKILL'), GRACE));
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
      // What the run started and left behind goes with it.
      signalled(child, 'SIGKILL');
      resolve(code ?? 128 + (signal === null ? 0 : constants.signals[signal]));
    });
  });
}
