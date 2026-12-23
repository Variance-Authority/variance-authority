/**
 * Whether a command starts Node, and which program it hands Node to run.
 *
 * Answered from the command alone, before it runs: `node` itself, a script
 * whose first line names Node, a package manager's shim for one, and a shell
 * line holding any of these. A program of another kind that starts Node in its
 * turn is not seen, as nothing it does is.
 */

import fs = require('node:fs');
import path = require('node:path');

// Taken once: a test that replaces one of these must neither answer the watch nor count its calls.
const { closeSync, openSync, readSync, realpathSync, statSync } = fs;

/** A command as `child_process` was handed it. */
interface Command {
  readonly file: string;
  /** Without the program's own name. */
  readonly args: readonly string[];
  readonly cwd: string;
  /** The `PATH` the command is looked up in. */
  readonly path: string;
}

/** The file Node runs, or null where it runs code no file holds. */
type Program = string | null;

/** Node's options whose value is the next argument, which is no program. */
const TAKES_A_VALUE = new Set([
  '-r', '--require', '--import', '--loader', '--experimental-loader', '-C', '--conditions', '--env-file',
  '--env-file-if-exists', '--input-type', '--experimental-default-type', '--title', '--test-name-pattern', '--test-reporter', '--test-reporter-destination', '--test-concurrency',
  '--watch-path', '--unhandled-rejections', '--icu-data-dir', '--openssl-config', '--diagnostic-dir', '--inspect-port',
]);

/** Node's options that run something other than a file: code on the command line, or a package's script. */
const INLINE = /^(?:-e|-p|-pe|--eval|--print|--run)(?:=|$)/;

const NODE = /^node(?:js)?(?:\.exe)?$/i;

/** How much of a file is read to tell what runs it: a package manager's shim says it within its first lines. */
const HEAD_BYTES = 2048;

/** Every Node program `command` starts, in the order it names them; none when it starts no Node. */
function nodePrograms(command: Command): Program[] {
  const file = found(command);
  if (file === undefined) return NODE.test(path.basename(command.file)) ? [mainOf(command)] : [];
  if (isShell(file)) {
    const line = shellLine(command.args);
    return line === undefined ? [] : linePrograms(line, command);
  }
  const real = realPath(file);
  if (NODE.test(path.basename(file)) || real === realPath(process.execPath)) return [mainOf(command)];
  const head = headOf(real);
  if (/^#![^\n]*\bnode\b/.test(head)) return [real];
  // A shim runs Node on a path from its own directory: `"$basedir/../tool/cli.js"`, or `"%dp0%\..\tool\cli.js"`.
  const shimmed = /(?:\$basedir|%~?dp0%?)[\\/]([^"\s]+\.[cm]?js)"/.exec(head);
  return shimmed === null ? [] : [realPath(path.resolve(path.dirname(file), shimmed[1]!.replaceAll('\\', '/')))];
}

/** What each command of a shell line starts, from the directory a `cd` before it moved to. */
function linePrograms(line: string, command: Omit<Command, 'file' | 'args'>): Program[] {
  let { cwd } = command;
  return shellCommands(line).flatMap(([file, ...args]) => {
    if (file === undefined) return [];
    if (file === 'cd') cwd = path.resolve(cwd, args[0] ?? '.');
    return nodePrograms({ ...command, cwd, file, args });
  });
}

/** The program among Node's own arguments: the first that is neither an option nor an option's value. */
function mainOf({ args, cwd }: Command): Program {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    if (INLINE.test(arg) || arg === '-') return null;
    if (arg === '--') return args[index + 1] === undefined ? null : asRun(path.resolve(cwd, args[index + 1]!));
    if (!arg.startsWith('-')) return asRun(path.resolve(cwd, arg));
    if (TAKES_A_VALUE.has(arg)) index += 1;
  }
  return null;
}

/** The file Node opens for `asked`, which may leave the extension out; `asked` itself where there is none. */
function asRun(asked: string): string {
  return realPath(['', '.js', '.json', '/index.js'].map((end) => asked + end).find(isFile) ?? asked);
}

/** The file a command's name means, looked up as the system does. */
function found({ file, cwd, path: searched }: Command): string | undefined {
  const ends = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : [''];
  const places = /[\\/]/.test(file) ? [path.resolve(cwd, file)] : searched.split(path.delimiter).map((place) => path.resolve(cwd, place, file));
  return places.flatMap((place) => ends.map((end) => place + end)).find(isFile);
}

function isShell(file: string): boolean {
  return /^(?:(?:ba|da|z|k)?sh|cmd\.exe)$/i.test(path.basename(file));
}

/** The line a shell was handed after `-c`, or `/c` on Windows, where Node wraps it in quotes. */
function shellLine(args: readonly string[]): string | undefined {
  const at = args.findIndex((arg) => /^(?:-[a-z]*c|\/c)$/i.test(arg));
  const line = at === -1 ? undefined : args[at + 1];
  return line === undefined || args[at] !== '/c' ? line : line.replace(/^"([\s\S]*)"$/, '$1');
}

/** The simple commands of a shell line, each as its words without the variables set before it. */
function shellCommands(line: string): string[][] {
  const commands: string[][] = [[]];
  for (const [text] of line.matchAll(/[;&|\n()]+|(?:"(?:\\.|[^"])*"|'[^']*'|\\.|[^\s;&|()"'\\])+/g)) {
    if (/^[;&|\n()]/.test(text)) commands.push([]);
    else commands.at(-1)!.push(text.replace(/"((?:\\.|[^"])*)"|'([^']*)'|\\(.)/g, (_all, double, single, escaped) => double ?? single ?? escaped));
  }
  return commands.map((words) => {
    const named = words.findIndex((word) => !/^(?:\w+=|exec$|env$)/.test(word));
    return named === -1 ? [] : words.slice(named);
  });
}

function isFile(file: string): boolean {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/** The file itself behind the links to it, as Node names a program; the path as given where nothing is there. */
function realPath(file: string): string {
  try {
    return realpathSync(file);
  } catch {
    return file;
  }
}

function headOf(file: string): string {
  let open: number;
  try {
    open = openSync(file, 'r');
  } catch {
    // A program this process may run and not read.
    return '';
  }
  try {
    const head = Buffer.alloc(HEAD_BYTES);
    return head.toString('latin1', 0, readSync(open, head, 0, HEAD_BYTES, 0));
  } finally {
    closeSync(open);
  }
}

export = { nodePrograms, linePrograms, realPath };
