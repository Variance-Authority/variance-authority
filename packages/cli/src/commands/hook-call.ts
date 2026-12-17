// compass: variance-authority.report.agent-surface

/**
 * One tool call of an agent, read from what its host hands a hook and written
 * back in the shape that host takes.
 *
 * The payload is Claude Code's `PostToolUse`, and no other module knows it: a
 * host with another payload is another reader here, answering the same `Call`.
 */

import { isAbsolute, relative, resolve } from 'node:path';

/** A read of one file, as the agent asked for it. */
export interface FileRead {
  /** Where the file may be: one path, or two when a `cd` leaves open which directory the payload's is. */
  readonly paths: readonly string[];
  /** Whether the whole file was asked for rather than a range of it. */
  readonly whole: boolean;
}

export interface Call {
  readonly session: string;
  /** The agent inside the session, when the host tells its agents apart. */
  readonly agent?: string;
  readonly id?: string;
  readonly tool: string;
  readonly cwd: string;
  /** How many characters of output the agent is given when nothing replaces them. */
  readonly before: number;
  readonly read?: FileRead;
  /** What the host takes to show `text` in place of the output. */
  readonly replacedBy: (text: string) => string;
}

type Fields = Readonly<Record<string, unknown>>;

function fieldsOf(value: unknown): Fields {
  return typeof value === 'object' && value !== null ? (value as Fields) : {};
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** The call a payload describes, or nothing when it describes none this can act on. */
export function callOf(payload: unknown): Call | undefined {
  const fields = fieldsOf(payload);
  const session = textOf(fields['session_id']);
  const cwd = textOf(fields['cwd']);
  const tool = textOf(fields['tool_name']);
  // The session names the log file, so it is held to what a file name may be.
  if (session === undefined || !/^[\w-]+$/.test(session) || cwd === undefined || tool === undefined) return undefined;

  const input = fieldsOf(fields['tool_input']);
  const response = fieldsOf(fields['tool_response']);
  const agent = textOf(fields['agent_id']);
  const id = textOf(fields['tool_use_id']);
  const call = { session, ...(agent === undefined ? {} : { agent }), ...(id === undefined ? {} : { id }), tool, cwd };

  const file = fieldsOf(response['file']);
  const content = textOf(file['content']);
  const asked = textOf(input['file_path']);
  if (tool === 'Read' && content !== undefined && asked !== undefined) {
    return {
      ...call,
      before: content.length,
      read: { paths: [resolve(cwd, asked)], whole: (input['offset'] ?? 1) === 1 && input['limit'] === undefined },
      replacedBy: (text) => shown({ ...response, file: { ...file, content: text, numLines: text.split('\n').length } }),
    };
  }
  const stdout = textOf(response['stdout']);
  const paths = wholeFileOf(textOf(input['command']) ?? '', cwd);
  return {
    ...call,
    before: stdout?.length ?? 0,
    ...(stdout === undefined || paths === undefined ? {} : { read: { paths, whole: true } }),
    replacedBy: (text) => {
      // The host keeps a long output in a file and names it: the text that replaces it is not in that file.
      const { persistedOutputPath: _path, persistedOutputSize: _size, ...rest } = response;
      return shown({ ...rest, stdout: text });
    },
  };
}

function shown(output: Fields): string {
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: output } });
}

/**
 * Where the one file a shell command prints whole may be, or nothing when it
 * does anything else. The host reports the directory as the command left it, or
 * as it was when the host puts it back, so a relative `cd` is read both ways.
 */
function wholeFileOf(command: string, cwd: string): readonly string[] | undefined {
  const moved = /^\s*cd\s+([^\s;&|<>$`'"\\*?]+)\s*&&\s*/.exec(command);
  const found = /^(?:cat(?:\s+-n)?|nl\s+-ba)\s+(?:"([^"$`\\]+)"|'([^']+)'|([^\s;&|<>$`'"\\*?(){}~-][^\s;&|<>$`'"\\*?(){}]*))\s*$/.exec(command.slice(moved?.[0].length ?? 0).trimStart());
  const path = found?.[1] ?? found?.[2] ?? found?.[3];
  if (path === undefined) return undefined;
  if (moved === null) return [resolve(cwd, path)];
  const after = resolve(cwd, moved[1] as string, path);
  return isAbsolute(moved[1] as string) ? [after] : [...new Set([resolve(cwd, path), after])];
}

/** A path as the agent reads it: from its own directory, and whole when it is outside. */
export function pathFrom(cwd: string, path: string): string {
  const near = relative(cwd, path);
  return near.startsWith('..') ? path : near;
}
