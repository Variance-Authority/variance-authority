// compass: variance-authority.reach.source-index

import { setTimeout } from 'node:timers/promises';
import { serveWorkspace } from '@variance-authority/help';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { isCI } from 'ci-info';
import { EXIT_CLEAN, type ExitCode } from '../exit.js';
import { runDaemon, stopOnProcessSignal, type Launch } from './daemon-run.js';

/** The agent host starts the workspace server. Its connection owns the watcher. */
export async function serveCheckout(streams: { readonly err: (text: string) => void; readonly launch?: Launch }, justAnswer: boolean): Promise<ExitCode> {
  const root = repositoryRoot(process.cwd());
  const close = serveWorkspace(root, { justAnswer });
  const lifetime = new AbortController();
  const { stop, detach } = stopOnProcessSignal(lifetime);
  process.stdin.once('end', stop);
  process.stdin.once('close', stop);
  const launch = streams.launch;
  const watching = justAnswer || isCI || launch === undefined
    ? undefined
    : keepCheckout(root, launch, streams.err, lifetime.signal).catch((error: unknown) => {
      streams.err(`variance: could not watch the checkout: ${error instanceof Error ? error.message : String(error)}\n`);
    });
  await new Promise<void>((resolve) => lifetime.signal.addEventListener('abort', () => resolve(), { once: true }));
  close();
  process.stdin.pause();
  process.stdin.off('end', stop);
  process.stdin.off('close', stop);
  detach();
  await watching;
  return EXIT_CLEAN;
}

async function keepCheckout(root: string, launch: Launch, log: (text: string) => void, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const outcome = await runDaemon(root, launch, { out: log, err: log }, signal);
    if (outcome === 'stopped') return;
    // The kernel releases this lock even when a session is killed. The file
    // does not change and there is no release event for a waiting session.
    await setTimeout(1_000, undefined, { signal }).catch((error: unknown) => {
      if (!signal.aborted) throw error;
    });
  }
}
