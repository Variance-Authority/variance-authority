/** `variance serve`, one connection of it: which tools it serves, and the daemon it keeps while an agent holds it. */

// compass: variance-authority.report.agent-surface

import { once } from 'node:events';
import { isCI } from 'ci-info';
import { keepsDaemon, loadConfig, loadRenderless } from '../config-load.js';
import { messageOf } from '../config-values.js';
import { EXIT_CLEAN, type ExitCode } from '../exit.js';
import type { Launch } from './daemon-run.js';

/**
 * Serve until the input ends. A config that renders nothing has no report, so
 * its connection answers the source questions alone, and so does a folder with
 * no config: an agent that connects needs nothing written first.
 *
 * The server is left open: an answer still being made is written, and then
 * nothing holds the process.
 */
export async function serveConnection(
  parsed: { readonly config: string; readonly configNamed?: boolean; readonly justAnswer?: boolean },
  streams: { readonly err: (text: string) => void; readonly launch?: Launch },
): Promise<ExitCode> {
  const justAnswer = parsed.justAnswer === true;
  const renderless = await loadRenderless(parsed.config, parsed.configNamed !== true);
  const config = renderless === undefined ? await loadConfig(parsed.config) : undefined;
  // Asked of the checkout the daemon would keep, which need not be the one the config is in.
  const keeps = !justAnswer && !isCI && keepsDaemon(process.cwd());
  // Heard from before the server reads its input, or an end that comes early is missed.
  const connection = new AbortController();
  for (const over of ['end', 'close'] as const) process.stdin.once(over, () => connection.abort());

  if (config !== undefined) await (await import('./serve.js')).serve(config, justAnswer ? { justAnswer } : {});
  else (await import('@variance-authority/help')).serveWorkspace(process.cwd(), { justAnswer });

  if (keeps && streams.launch !== undefined) {
    const { launch, err } = streams;
    const [{ keepCheckout }, { topLevel }] = await Promise.all([import('./daemon-run.js'), import('./since.js')]);
    // A client set up for every project may start the server in a home folder, and nobody asked to have that indexed.
    if (await topLevel(process.cwd()) === undefined) err(`variance: ${process.cwd()} is not in a git checkout, so no daemon keeps it\n`);
    // The folder the tools answer from, as `variance daemon` keeps it. Every line goes to stderr: stdout is the protocol.
    else await keepCheckout(process.cwd(), launch, { out: err, err }, connection.signal)
      .catch((error: unknown) => err(`variance: no daemon keeps this checkout: ${messageOf(error)}\n`));
  }
  if (!connection.signal.aborted) await once(connection.signal, 'abort');
  return EXIT_CLEAN;
}
