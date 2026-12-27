// compass: variance-authority.report.agent-surface

/**
 * One tool call of an agent, read from what its host hands a hook and written
 * back in the shape that host takes.
 *
 * The payload is Claude Code's, and no other module knows it: a host with
 * another payload is another reader here, answering the same `Call`.
 */

import { resolve } from 'node:path';
import { isRecord } from '../config-values.js';
import { namesIn, type Searched, searchedBy } from './hook-search.js';
import { pathAt, type Ran, ranBy } from './hook-shell.js';

const [READ, SHELL, SEARCH] = ['Read', 'Bash', 'Grep'];

/** The event {@link callOf} reads, and the tools whose calls it answers, as the host's settings name them. */
export const ANSWERED = { event: 'PostToolUse', tools: [READ, SHELL, SEARCH] } as const;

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
  return isRecord(value) ? value : {};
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
  if (tool === READ && asked !== undefined && (content !== undefined || unchanged)) {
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
  const command = textOf(input['command']) ?? '';
  const ran = ranBy(command, cwd, home);
  const searched = tool === SEARCH ? grepped(input, cwd) : searchedBy(ran, home);
  const whole = wholeFileOf(ran, home);
  return {
    ...call,
    before: (stdout ?? textOf(response['content']))?.length ?? 0,
    ...(searched.length === 0 ? {} : { searched }),
    ...(stdout === undefined || whole === undefined ? {} : {
      read: {
        paths: whole.paths,
        whole: true,
        all: true,
        unchanged: false,
        printed: { kept: whole.numbered ? stdout.replace(/^[ \t]*\d+\t/gm, '') : stdout, cut: response['persistedOutputPath'] !== undefined },
      },
    }),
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
  return namesIn(textOf(input['pattern']) ?? '').map((name) => ({ name, places }));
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
  return JSON.stringify({ hookSpecificOutput: { hookEventName: ANSWERED.event, ...answer } });
}

/**
 * The one file a shell command prints whole: where it may be, and whether its
 * lines come numbered. Nothing when the command does anything else. The text
 * printed is compared with the file's, so a spelling read wrongly replaces nothing.
 */
function wholeFileOf([only, ...others]: readonly Ran[], home: string): { readonly paths: FileRead['paths']; readonly numbered: boolean } | undefined {
  if (only === undefined || others.length > 0) return undefined;
  const numbered = /^(?:cat -n|nl -ba)$/.test(only.words.slice(0, 2).map(({ text }) => text).join(' '));
  if (!numbered && only.words[0]?.text !== 'cat') return undefined;
  const [path, ...more] = only.words.slice(numbered ? 2 : 1);
  if (path === undefined || more.length > 0 || path.text.startsWith('-')) return undefined;
  const [first, ...second] = only.dirs.flatMap((dir) => pathAt(path, dir, home) ?? []);
  return first === undefined ? undefined : { paths: [first, ...second], numbered };
}
