/**
 * What `ps` says of running processes: one set of fields and one parser for
 * every reader of the table. `lstart` is a calendar date in both BSD and procps
 * `ps`, truncated to the second, read under the C locale so it parses.
 */

import { execFile, spawnSync } from 'node:child_process';

/** A running process: its parent, its group, and when it started, which tells it apart from a later one given the same number. */
export interface ProcessRow {
  readonly of: number;
  readonly group: number;
  readonly since: string;
}

const FIELDS = ['-o', 'pid=,ppid=,pgid=,lstart='];

const env = (): NodeJS.ProcessEnv => ({ ...process.env, LC_ALL: 'C' });

/** The processes `ps` printed with {@link FIELDS}, by number. */
function rows(out: string): Map<number, ProcessRow> {
  const all = new Map<number, ProcessRow>();
  for (const line of out.split('\n')) {
    const [, own, of, group, since] = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*\S)/.exec(line) ?? [];
    if (own !== undefined && of !== undefined && group !== undefined && since !== undefined) all.set(Number(own), { of: Number(of), group: Number(group), since });
  }
  return all;
}

/** Every running process, read now; empty when `ps` could not say. */
export function processTable(): Map<number, ProcessRow> {
  return rows(spawnSync('ps', ['-A', ...FIELDS], { encoding: 'utf8', env: env() }).stdout ?? '');
}

/** When `pid` started, in epoch milliseconds at the start of its second, or undefined when the table cannot say. */
export function processStarted(pid: number): Promise<number | undefined> {
  return new Promise((resolve) => {
    execFile('ps', [...FIELDS, '-p', String(pid)], { env: env() }, (error, stdout) => {
      const since = error ? undefined : rows(stdout).get(pid)?.since;
      const started = since === undefined ? NaN : Date.parse(since);
      resolve(Number.isNaN(started) ? undefined : started);
    });
  });
}
