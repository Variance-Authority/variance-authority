/** `variance serve`, one connection of it: which tools it serves, and the daemon it keeps while an agent holds it. */

// compass: variance-authority.report.agent-surface

import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { rootConfig } from '@variance-authority/sense/record-location';
import { isCI } from 'ci-info';
import { daemonIn, loadConfig, loadRenderless } from '../config-load.js';
import { EXIT_CLEAN, type ExitCode } from '../exit.js';
import { daemonFor } from './daemon.js';
import type { Launch } from './daemon-run.js';
import { topLevel } from './since.js';

/**
 * Serve until the input ends. A config that renders nothing has no report, so
 * its connection answers the source questions alone, and so does a folder with
 * no config.
 *
 * The server is left open: an answer still being made is written, and then
 * nothing holds the process.
 */
export async function serveConnection(
  parsed: { readonly config: string; readonly configNamed?: boolean; readonly justAnswer?: boolean },
  streams: { readonly err: (text: string) => void; readonly launch?: Launch },
): Promise<ExitCode> {
  const justAnswer = parsed.justAnswer === true;
  // An agent that connects needs nothing written first, but a file it was pointed at has to be there.
  const written = parsed.configNamed === true || existsSync(parsed.config);
  const config = written && (await loadRenderless(parsed.config)) === undefined ? await loadConfig(parsed.config) : undefined;
  // Asked of the checkout the daemon would keep, which need not be the one the config is in.
  const root = process.cwd();
  const setting = daemonIn(rootConfig(root));
  // Heard from before the server reads its input, or an end that comes early is missed.
  const connection = new AbortController();
  for (const over of ['end', 'close'] as const) process.stdin.once(over, () => connection.abort());

  if (config !== undefined) await (await import('./serve.js')).serve(config, justAnswer ? { justAnswer } : {});
  else {
    const [{ serveWorkspace }, { mainlineAsked }] = await Promise.all([import('@variance-authority/help'), import('./serve-mainline.js')]);
    serveWorkspace(root, { justAnswer, mainline: mainlineAsked(root) });
  }

  const inGit = (await topLevel(root)) !== undefined;
  const { launch, why } = daemonFor({ setting, justAnswer, ci: isCI, launch: streams.launch, inGit });
  if (why !== undefined) streams.err(`variance: ${root} ${why}\n`);
  // The folder the tools answer from, as `variance daemon` keeps it. Every line goes to stderr: stdout is the protocol.
  if (launch !== undefined) await (await import('./daemon-run.js')).keepCheckout(root, launch, { out: streams.err, err: streams.err }, connection.signal);
  if (!connection.signal.aborted) await once(connection.signal, 'abort');
  return EXIT_CLEAN;
}
