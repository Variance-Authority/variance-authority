// compass: variance-authority.report.agent-surface

/**
 * What the hook did, one line a call, in `<cache>/hook/<session>.jsonl`.
 *
 * It is written for somebody asking whether the hook helps: how often a skeleton
 * was enough, and how often the agent went on to the whole file. It is also what
 * the hook remembers, since a repeated read is answered by finding the first one
 * here. It stays on this machine, in the primary checkout's cache so a removed
 * worktree does not take it, and holds neither a command nor any file's text:
 * `session` and `call` find both in the agent's own transcript.
 */

import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { primaryCacheRoot, repositoryRoot } from '@variance-authority/sense/cache-root';

/** Why an output was left as it was. */
export type Why = 'another call' | 'a range' | 'not parsed here' | 'not on disk' | 'either of two files' | 'another text' | 'unchanged' | 'small' | 'asked again' | 'no outline' | 'nothing to show';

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
  readonly did: 'skeleton' | 'left';
  readonly why?: Why;
  /** What stopped the outline: the file does not parse, or the parser did not load. */
  readonly error?: string;
  /** Whether the agent was given the skeleton: `false` under `--log-only`. */
  readonly replaced: boolean;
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

/** Whether `agent` was already given the skeleton of `file` in this log. */
export function wasGiven(path: string, agent: string | undefined, file: string): boolean {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return false;
  }
  return text.split('\n').some((row) => {
    if (!row.includes('"replaced":true')) return false;
    const line = JSON.parse(row) as LogLine;
    return line.file === file && line.agent === agent;
  });
}

/** Append one line. Throws when it cannot, so a caller never acts on what it could not remember. */
export function write(path: string, line: LogLine): void {
  mkdirSync(join(path, '..'), { recursive: true });
  appendFileSync(path, `${JSON.stringify(line)}\n`);
}
