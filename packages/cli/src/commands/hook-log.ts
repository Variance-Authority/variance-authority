// compass: variance-authority.report.agent-surface

/**
 * What the hook did, one line a call, in `<cache>/hook/<session>.jsonl`.
 *
 * It is written for somebody asking whether the hook helps: how often a skeleton
 * was enough, and how often the agent went on to the whole file. It is also what
 * the hook remembers, since a repeated read is answered by finding the first one
 * here. It stays on this machine, in the primary checkout's cache so a removed
 * worktree does not take it, and holds neither a command nor any file's text,
 * only the declared names a note was about:
 * `session` and `call` find both in the agent's own transcript.
 */

import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { primaryCacheRoot, repositoryRoot } from '@variance-authority/sense/cache-root';
import type { Call } from './hook-call.js';

/** Why an output was left as it was. */
export type Why = 'another call' | 'a range' | 'not parsed here' | 'not on disk' | 'either of two files' | 'either of two folders' | 'another text' | 'unchanged' | 'small' | 'asked again' | 'no outline' | 'nothing to show' | 'noted before' | 'not one declaration' | 'not exported' | 'used in one file' | 'not of a file searched' | 'no index';

export interface LogLine {
  /** When the hook ran, as an ISO 8601 instant. */
  readonly at: string;
  readonly session: string;
  readonly agent?: string;
  /** The host's id of the tool call. */
  readonly call?: string;
  readonly tool: string;
  /** The absolute path of the file read, when the call read one: the agent's directory moves inside a session. */
  readonly file?: string;
  /** The declared names a note was about. */
  readonly names?: readonly string[];
  readonly did: 'skeleton' | 'note' | 'left';
  readonly why?: Why;
  /** What stopped the answer: the file does not parse, the parser did not load, or the index was not read. */
  readonly error?: string;
  /** Characters of output before and after. The same when it was left. */
  readonly before: number;
  readonly after: number;
  /** How long the hook took to decide, without the time node takes to start. */
  readonly ms: number;
}

/** Where the log of `session` is, for an agent standing in `cwd`. */
export function logPath(cwd: string, session: string): string {
  return join(primaryCacheRoot(repositoryRoot(cwd)), 'hook', `${session}.jsonl`);
}

/** The files whose skeleton, and the names whose note, the agent of `call` was already given in this log, which is not opened for a call that read no file and searched for no name. */
export function givenTo({ agent, read, searched }: Call, path: string): ReadonlySet<string> {
  if (read === undefined && searched === undefined) return new Set();
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return new Set();
  }
  const rows = text.split('\n').filter((row) => /"did":"(?:skeleton|note)"/.test(row)).flatMap(rowOf);
  return new Set(rows.flatMap(({ agent: to, file, names = [] }) => (to !== agent ? [] : file === undefined ? names : [file])));
}

/** The line a row holds, or none when its writer was stopped halfway: the rest of the log still counts. */
function rowOf(row: string): readonly LogLine[] {
  try {
    return [JSON.parse(row) as LogLine];
  } catch {
    return [];
  }
}

/** Append one line. Throws when it cannot, so a caller never acts on what it could not remember. */
export function write(path: string, line: LogLine): void {
  mkdirSync(join(path, '..'), { recursive: true });
  appendFileSync(path, `${JSON.stringify(line)}\n`);
}
