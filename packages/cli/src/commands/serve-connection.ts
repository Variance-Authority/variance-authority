/** `variance serve`, one connection of it: which tools it serves, and the daemon it keeps while an agent holds it. */

// compass: variance-authority.reach.source-index

import { once } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import { isCI } from 'ci-info';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { loadConfig, loadRenderless } from '../config-load.js';
import { messageOf } from '../config-values.js';
import { EXIT_CLEAN, type ExitCode } from '../exit.js';
import type { Launch } from './daemon-run.js';

/**
 * Serve until the input ends. A config that renders nothing has no report, so
 * its connection answers the source questions alone.
 *
 * The server is left open: an answer still being made is written, and then
 * nothing holds the process.
 */
export async function serveConnection(
  parsed: { readonly config: string; readonly justAnswer?: boolean },
  streams: { readonly err: (text: string) => void; readonly launch?: Launch },
): Promise<ExitCode> {
  const justAnswer = parsed.justAnswer === true;
  const renderless = await loadRenderless(parsed.config);
  const config = renderless === undefined ? await loadConfig(parsed.config) : undefined;
  // Heard from before the server reads its input, or an end that comes early is missed.
  const connection = new AbortController();
  for (const over of ['end', 'close'] as const) process.stdin.once(over, () => connection.abort());

  if (config !== undefined) await (await import('./serve.js')).serve(config, justAnswer ? { justAnswer } : {});
  else (await import('@variance-authority/help')).serveWorkspace(process.cwd(), { justAnswer });

  if ((config ?? renderless)?.daemon === true && !justAnswer && !isCI && streams.launch !== undefined) {
    await keepCheckout(repositoryRoot(process.cwd()), streams.launch, streams.err, connection.signal).catch((error: unknown) => {
      streams.err(`variance: no daemon keeps this checkout: ${messageOf(error)}\n`);
    });
  }
  if (!connection.signal.aborted) await once(connection.signal, 'abort');
  return EXIT_CLEAN;
}

/** Keep the checkout for as long as the connection lasts, waiting while another daemon does. */
async function keepCheckout(root: string, launch: Launch, err: (text: string) => void, connection: AbortSignal): Promise<void> {
  const { runDaemon } = await import('./daemon-run.js');
  while (!connection.aborted) {
    // Every line goes to stderr: stdout is the protocol.
    if (await runDaemon(root, launch, { out: err, err }, connection) === 'ended') return;
    // The system lets the claim go even when its holder is killed, and tells nobody. Waiting inside the lock call
    // instead could not be given up when the connection closes, so this asks again.
    await setTimeout(1_000, undefined, { signal: connection }).catch(() => undefined);
  }
}
