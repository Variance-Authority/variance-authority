// compass: variance-authority.report.agent-surface

/**
 * `variance hook`: what an agent's host calls after a tool call, to give the
 * agent the skeleton of a large source file in place of its text, or a note
 * beside a search for a declared name.
 *
 * It never refuses a call and never fails one. What it does not know, cannot
 * read or cannot write to its log is left as it was, and the same read asked
 * twice is given whole, so the agent always has a way to the text.
 */

import { homedir } from 'node:os';
import { text } from 'node:stream/consumers';
import { EXIT_CLEAN, type ExitCode } from '../exit.js';
import type { Streams } from './configless.js';
import { messageOf } from '../config-values.js';
import { callOf } from './hook-call.js';
import { given, lineOf, saidTo, wanted } from './hook-decide.js';
import { outlineAt, standingAt } from './hook-files.js';
import { givenTo, logPath, write } from './hook-log.js';
import { noteOf } from './hook-note.js';

/** Answer one call. `input` is the host's payload, read from stdin when absent. */
export async function runHook(streams: Pick<Streams, 'out' | 'err'>, input?: string): Promise<ExitCode> {
  try {
    const start = performance.now();
    const call = callOf(JSON.parse(input ?? (await text(process.stdin))), homedir());
    if (call === undefined) return EXIT_CLEAN;

    const { read, searched, cwd } = call;
    const log = logPath(cwd, call.session);
    const had = givenTo(call, log);
    const answer = searched === undefined ? given(await outlineAt(wanted(read, standingAt(read), had), cwd), cwd) : await noteOf(searched, had, cwd);
    // Written first: an answer nobody remembers giving would be given again to the agent asking for the text.
    write(log, lineOf(call, answer, new Date(), performance.now() - start));
    streams.out(saidTo(call, answer));
  } catch (error) {
    // The call already happened, and its output is the agent's whether this ran or not.
    streams.err(`variance hook: ${messageOf(error)}\n`);
  }
  return EXIT_CLEAN;
}
