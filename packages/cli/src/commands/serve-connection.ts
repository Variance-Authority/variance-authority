/** `variance serve`, one connection of it: which tools it serves, and the daemon it keeps while an agent holds it. */

// compass: variance-authority.report.agent-surface

import { once } from 'node:events';
import { realpathSync } from 'node:fs';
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
    // Every line goes to stderr: stdout is the protocol.
    const { launch, err } = streams;
    const none = (why: string): void => err(`variance: no daemon keeps this checkout: ${why}\n`);
    const root = realpathSync(repositoryRoot(process.cwd()));
    // The tools answer from the index of the folder the server runs in, and the daemon would keep the root's.
    if (realpathSync(process.cwd()) !== root) none(`start \`variance serve\` at ${root}, the repository root, to have one`);
    else {
      const { keepCheckout } = await import('./daemon-run.js');
      await keepCheckout(root, launch, { out: err, err }, connection.signal).catch((error: unknown) => none(messageOf(error)));
    }
  }
  if (!connection.signal.aborted) await once(connection.signal, 'abort');
  return EXIT_CLEAN;
}
