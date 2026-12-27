/**
 * A question's side of `variance daemon`: the files the two share beside the
 * index, and the wait until every edit made before the question is indexed.
 * The native command line waits the same way, in `cli_daemon.rs`.
 */

// compass: variance-authority.reach.source-index

import { existsSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';

/** The daemon's file beside the index: touched every second while it runs. */
export const daemonPath = (index: string): string => `${index}.daemon`;
/** Where questions leave their files. */
export const askedPath = (index: string): string => `${index}.asked`;

/** Older than this, the daemon that touched its file is gone. The native reader holds the same number. */
const GONE_AFTER = 5_000;
/** A question is answered from what is published rather than kept longer than this. */
const PATIENCE = 30_000;

/** Whether a daemon keeps this index now. */
export function daemonAlive(index: string): boolean {
  const kept = statSync(daemonPath(index), { throwIfNoEntry: false });
  return kept !== undefined && Date.now() - kept.mtimeMs < GONE_AFTER;
}

let questions = 0;

/**
 * Wait for the daemon to index every edit made before this call. True when it
 * says it has; false at once without a daemon, and after saying why to `say`
 * when the answer comes from the last index it finished.
 */
export async function daemonCaughtUp(index: string, say: (text: string) => void): Promise<boolean> {
  if (!daemonAlive(index)) return false;
  // One process may ask twice in a millisecond, and each question is its own file.
  const asked = `${askedPath(index)}/${process.pid}-${Date.now()}-${questions += 1}.ask`;
  try {
    writeFileSync(asked, '');
  } catch (error) {
    say(`variance: \`variance daemon\` keeps this index, and it could not be asked to catch up: ${error instanceof Error ? error.message : String(error)}\n`);
    return false;
  }
  const started = performance.now();
  while (existsSync(asked)) {
    const why = performance.now() - started > PATIENCE ? 'is still at it after 30 s' : daemonAlive(index) ? undefined : 'stopped';
    if (why !== undefined) {
      rmSync(asked, { force: true });
      say(`variance: \`variance daemon\` ${why}; this answer is from the last index it finished\n`);
      return false;
    }
    await pause(5);
  }
  const failed = asked.replace(/ask$/u, 'failed');
  if (!existsSync(failed)) return true;
  rmSync(failed, { force: true });
  say('variance: `variance daemon` could not update the index, and its output says why; this answer is from the last one it finished\n');
  return false;
}
