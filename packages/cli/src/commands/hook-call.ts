// compass: variance-authority.report.agent-surface

/**
 * One tool call of an agent, read from what its host hands a hook and written
 * back in the shape that host takes.
 *
 * The payload is Claude Code's `PostToolUse`, and no other module knows it: a
 * host with another payload is another reader here, answering the same `Call`.
 */

import { isAbsolute, join, resolve } from 'node:path';
import { EXTENDED, namesIn, PATH, pathOf, type Searched, searchedBy } from './hook-search.js';

/** A read of one file, as the agent asked for it. */
export interface FileRead {
  /** Where the file may be: one path, or two when a `cd` leaves open which directory the payload's is. */
  readonly paths: readonly [string, ...string[]];
  /** Whether the whole file was asked for rather than a range of it. */
  readonly whole: boolean;
  /** Whether every line came back, by a range or not. */
  readonly all: boolean;
  /** Whether the host gave no text, because it had given this file before and the file has not changed. */
  readonly unchanged: boolean;
  /** What a shell printed, which tells the file from another of its name. */
  readonly printed?: Printed;
}

/** A text a shell printed, without the line numbers it was asked to add. */
export interface Printed {
  readonly kept: string;
  /** Whether the host kept only its beginning. */
  readonly cut: boolean;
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
  /** The names the call searched for, when it searched for any. */
  readonly searched?: readonly Searched[];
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
export function callOf(payload: unknown, home: string): Call | undefined {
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
  const unchanged = response['type'] === 'file_unchanged';
  if (tool === 'Read' && asked !== undefined && (content !== undefined || unchanged)) {
    return {
      ...call,
      before: content?.length ?? 0,
      read: {
        paths: [resolve(cwd, asked)],
        whole: (input['offset'] ?? 1) === 1 && input['limit'] === undefined,
        // The host counts what follows the last line break as one more line.
        all: file['startLine'] === 1 && Number(file['numLines']) >= Number(file['totalLines']) - 1,
        unchanged,
      },
      replacedBy: (text) => shown({ updatedToolOutput: { ...response, file: { ...file, content: text, numLines: text.split('\n').length } } }),
    };
  }
  const stdout = textOf(response['stdout']);
  const { command, dirs } = standing(textOf(input['command']) ?? '', cwd, home);
  const searched = tool === 'Grep' ? grepped(input, cwd) : searchedBy(command, dirs);
  const paths = wholeFileOf(command, dirs);
  const printed = (kept: string): Printed => ({
    kept: /^(?:cat\s+-n|nl\s+-ba)\s/.test(command) ? kept.replace(/^[ \t]*\d+\t/gm, '') : kept,
    cut: response['persistedOutputPath'] !== undefined,
  });
  return {
    ...call,
    before: (stdout ?? textOf(response['content']))?.length ?? 0,
    ...(searched.length === 0 ? {} : { searched }),
    ...(stdout === undefined || paths === undefined ? {} : { read: { paths, whole: true, all: true, unchanged: false, printed: printed(stdout) } }),
    replacedBy: (text) => {
      // The host keeps a long output in a file and names it: the text that replaces it is not in that file.
      const { persistedOutputPath: _path, persistedOutputSize: _size, ...rest } = response;
      return shown({ updatedToolOutput: { ...rest, stdout: text } });
    },
  };
}

/** What the host's own search tool was asked for. */
function grepped(input: Fields, cwd: string): readonly Searched[] {
  const places = [resolve(cwd, textOf(input['path']) ?? '.')];
  return namesIn(textOf(input['pattern']) ?? '', EXTENDED).map((name) => ({ name, places }));
}

/** Whether `text`, a file's, is what a shell printed: all of it, or its beginning when the host kept no more. */
export function isPrinted({ kept, cut }: Printed, text: string): boolean {
  const [file, shell] = [comparable(text), comparable(cut ? kept.slice(0, kept.lastIndexOf('\n') + 1) : kept)];
  return shell !== '' && (cut ? file.startsWith(shell) : file === shell);
}

/** A text as it is compared: the host trims what a shell printed, and a file may begin with a byte order mark. */
function comparable(text: string): string {
  return text.replace(/\r\n/g, '\n').trim();
}

/** What the host takes to show `text` beside the output, which stays as it was. */
export function besides(text: string): string {
  return shown({ additionalContext: text });
}

function shown(answer: Fields): string {
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', ...answer } });
}

/**
 * A command without the one `cd` it may open with, and where the rest may have
 * run. The host reports the directory as the command left it, or as it was when
 * the host puts it back, so a relative `cd` is read both ways.
 */
function standing(command: string, cwd: string, home: string): { readonly command: string; readonly dirs: readonly [string, ...string[]] } {
  const moved = /^\s*cd\s+(~(?=[\s/])|(?=[^~-]))([^\s;&|<>$`'"\\*?~]*)\s*&&\s*/.exec(command);
  const rest = command.slice(moved?.[0].length ?? 0).trimStart();
  if (moved === null) return { command: rest, dirs: [cwd] };
  const to = moved[1] === '~' ? join(home, moved[2] as string) : (moved[2] as string);
  return { command: rest, dirs: isAbsolute(to) ? [to] : [cwd, resolve(cwd, to)] };
}

/** A command that prints one whole file and does nothing else. */
const WHOLE = new RegExp(`^(?:cat(?:\\s+-n)?|nl\\s+-ba)\\s+(?:${PATH})\\s*$`);

/** Where the one file a shell command prints whole may be, or nothing when it does anything else. */
function wholeFileOf(command: string, [dir, moved = dir]: readonly [string, ...string[]]): FileRead['paths'] | undefined {
  const found = WHOLE.exec(command);
  if (found === null) return undefined;
  const path = pathOf(found);
  const [stayed, left] = [resolve(dir, path), resolve(moved, path)];
  return stayed === left ? [left] : [stayed, left];
}
