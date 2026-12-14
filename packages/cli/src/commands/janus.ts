// compass: variance-authority.reach
/**
 * `variance janus`: files rolled back to their text at a ref, under a command
 * run on the code as it is, in place.
 *
 * Each named file is served at its base text to every process the command
 * starts, whether the checkout holds it or deleted it, and a named file the
 * checkout added is hidden, so a commit's whole change rolls back; every other
 * file is the checkout's. Nothing is written, so a killed run leaves the
 * checkout as it was, and no second tree is made.
 *
 * The serving happens under the runner, so a reader below it escapes quietly.
 * Each process notes the served files it read, and a run that never read one
 * fails and names it: a green that read the head's text is not the base's. A
 * hidden file is shown hidden only by a lookup that found it absent, so the run
 * names each, and whether anything looked; one nobody looked up fails nothing.
 */

import { realpath, stat } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { serveBase } from '@variance-authority/sense/test-selection';
import { EXIT_REVIEW, OperatorError } from '../exit.js';
import type { ParsedJanus } from '../janus-args.js';
import type { Streams } from './configless.js';
import { diffPoint } from './since.js';

/** Run `parsed`'s command with its files rolled back, answering its exit, or 1 when a served file went unread. */
export async function runJanus({ since, files, run }: ParsedJanus, streams: Pick<Streams, 'err'>, cwd = process.cwd()): Promise<number> {
  const { texts, deleted } = await baseTexts(since, files, cwd);
  const ran = await serveBase(texts, deleted, run, cwd);
  if (ran === undefined) throw new OperatorError(`\`${run[0]}\` could not be started: no such command`);
  const { exit, unread, unsought } = ran;
  const sided = Object.keys(texts).filter((file) => texts[file] === null || deleted.has(file));
  if (sided.length > 0) {
    streams.err(
      'Rolled back where one side lacks the file:\n' +
        sided.map((file) => `  ${relative(cwd, file)}: ${texts[file] !== null ? `deleted since \`${since}\`, served at its text there` : `added since \`${since}\`, hidden, and ${unsought.includes(file) ? 'never looked up, so nothing shows the run missed it' : 'looked up as absent'}`}\n`).join(''),
    );
  }
  if (unread.length === 0) return exit;
  streams.err(
    `Not the base's run: no process read ${unread.length === 1 ? 'this file' : 'these files'} as of \`${since}\`, so what ran is not shown to be the base's:\n` +
      unread.map((file) => `  ${relative(cwd, file)}\n`).join('') +
      'Run the tests these files hold, or a runner that reads them through Node.\n',
  );
  return exit === 0 ? EXIT_REVIEW : exit;
}

/**
 * Each file by real path, the spelling git's top level and Node's resolver use,
 * with its text at the merge base with `since`, or `null` when only the checkout
 * holds it; `deleted` holds those only the base does. Refused when neither holds
 * it, or the checkout lacks the folder a deleted file was in.
 */
async function baseTexts(since: string, files: readonly string[], cwd: string): Promise<{ texts: Record<string, string | null>; deleted: Set<string> }> {
  const point = await diffPoint(since, [], cwd);
  if (point === undefined) throw new OperatorError(`\`--since ${since}\` could not be read at its merge base`);
  const texts: Record<string, string | null> = {};
  const deleted = new Set<string>();
  for (const file of files) {
    const held = await realpath(resolve(cwd, file)).catch(() => undefined);
    if (held !== undefined && !(await stat(held)).isFile()) throw new OperatorError(`\`${file}\` is not a file in the checkout: janus rolls back files`);
    const folder = held === undefined ? await realpath(dirname(resolve(cwd, file))).catch(() => undefined) : undefined;
    const path = held ?? join(folder ?? dirname(resolve(cwd, file)), basename(file));
    const base = await point.at(relative(point.repository, path));
    if (held === undefined && base === undefined) throw new OperatorError(`\`${file}\` is in neither the checkout nor \`${since}\`: janus rolls back a file one side holds`);
    if (held === undefined && folder === undefined) throw new OperatorError(`\`${file}\` was deleted with its folder, which janus does not serve: name a file in a folder the checkout holds`);
    texts[path] = base ?? null;
    if (held === undefined) deleted.add(path);
  }
  return { texts, deleted };
}
