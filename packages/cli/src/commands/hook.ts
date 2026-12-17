// compass: variance-authority.report.agent-surface

/**
 * `variance hook`: what an agent's host calls after a tool call, to give the
 * agent the skeleton of a large source file in place of its text.
 *
 * It never refuses a call and never fails one. What it does not know, cannot
 * read or cannot write to its log is left as it was, and the same read asked
 * twice is given whole, so the agent always has a way to the text.
 */

import { existsSync, statSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { EXIT_CLEAN, type ExitCode } from '../exit.js';
import type { ParsedHook } from '../hook-args.js';
import type { Streams } from './configless.js';
import { type Call, callOf, pathFrom } from './hook-call.js';
import { logPath, type LogLine, wasGiven, type Why, write } from './hook-log.js';
import { skeletonOf } from './hook-skeleton.js';

/** The most bytes of a file that are given as they are: past it, a skeleton is worth its turn. */
const WHOLE_BYTES = 10_000;

/** The files the parser behind the skeleton reads. */
const PARSED = /\.[cm]?[jt]sx?$/;

/** Answer one call. `input` is the host's payload, read from stdin when absent. */
export async function runHook({ logOnly }: ParsedHook, streams: Pick<Streams, 'out' | 'err'>, input?: string): Promise<ExitCode> {
  try {
    const start = performance.now();
    const call = callOf(JSON.parse(input ?? (await text(process.stdin))));
    if (call === undefined) return EXIT_CLEAN;

    const log = logPath(call.cwd, call.session);
    const { paths } = call.read ?? { paths: [] };
    const there = paths.filter((path) => existsSync(path));
    const file = there.length > 1 ? undefined : (there[0] ?? paths[0]);
    const answer = await answerTo(call, file, log);
    const given = 'skeleton' in answer ? answer.skeleton : undefined;
    const line: LogLine = {
      at: new Date().toISOString(),
      session: call.session,
      ...(call.agent === undefined ? {} : { agent: call.agent }),
      ...(call.id === undefined ? {} : { call: call.id }),
      tool: call.tool,
      ...(file === undefined ? {} : { file }),
      ...('why' in answer ? { did: 'left', ...answer } : { did: 'skeleton' }),
      replaced: given !== undefined && !logOnly,
      before: call.before,
      after: given?.length ?? call.before,
      ms: Math.round(performance.now() - start),
    };
    // Written first: a skeleton nobody remembers giving would be given again to the agent asking for the text.
    write(log, line);
    if (given !== undefined && !logOnly) streams.out(`${call.replacedBy(given)}\n`);
  } catch (error) {
    // The call already happened, and its output is the agent's whether this ran or not.
    streams.err(`variance hook: ${messageOf(error)}\n`);
  }
  return EXIT_CLEAN;
}

async function answerTo(call: Call, file: string | undefined, log: string): Promise<{ readonly skeleton: string } | { readonly why: Why; readonly error?: string }> {
  const { read } = call;
  if (read === undefined) return { why: 'another call' };
  if (!read.whole) return { why: 'a range' };
  if (file === undefined) return { why: 'either of two files' };
  if (!PARSED.test(file)) return { why: 'not parsed here' };
  const size = statSync(file, { throwIfNoEntry: false })?.size;
  if (size === undefined) return { why: 'not on disk' };
  if (size <= WHOLE_BYTES) return { why: 'small' };
  if (wasGiven(log, call.agent, file)) return { why: 'asked again' };

  const name = pathFrom(call.cwd, file);
  let outline;
  try {
    // Loaded here: the parser is most of what this command loads, and most calls need none of it.
    const { outlineOf } = await import('@variance-authority/package/outline');
    outline = outlineOf(file, name);
  } catch (error) {
    return { why: 'no outline', error: messageOf(error) };
  }
  const skeleton = skeletonOf(outline, name);
  return skeleton === undefined ? { why: 'nothing to show' } : { skeleton };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
