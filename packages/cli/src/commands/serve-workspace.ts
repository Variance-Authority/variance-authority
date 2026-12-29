// compass: variance-authority.reach.source-index

import { setTimeout as delay } from 'node:timers/promises';
import { serveWorkspace } from '@variance-authority/help';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { isCI } from 'ci-info';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import { runDaemon, type Launch } from './daemon-run.js';

/** The agent host starts the workspace server. Its connection owns the watcher. */
export async function serveCheckout(streams: { readonly err: (text: string) => void; readonly launch?: Launch }, justAnswer: boolean): Promise<ExitCode> {
  const root = repositoryRoot(process.cwd());
  const close = serveWorkspace(root, { justAnswer });
  const lifetime = new AbortController();
  const stop = (): void => lifetime.abort();
  process.stdin.once('end', stop);
  process.stdin.once('close', stop);
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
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
  process.off('SIGINT', stop);
  process.off('SIGTERM', stop);
  await watching;
  return EXIT_CLEAN;
}

async function keepCheckout(root: string, launch: Launch, log: (text: string) => void, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const exit = await runDaemon(root, launch, { out: log, err: log }, signal);
    if (exit !== EXIT_OPERATOR) return;
    // Another session owns the same lock. Take over only after it lets go.
    await delay(1_000, undefined, { signal }).catch((error: unknown) => {
      if (!signal.aborted) throw error;
    });
  }
}
