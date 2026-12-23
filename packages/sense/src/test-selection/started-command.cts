// compass: variance-authority.reach.crossings
/**
 * Which Node program a command starts, decided from the command and the files it names.
 *
 * It reads nothing itself. Where a file it was not told of could change the
 * answer it says which, and is asked again with that file read: a script's first
 * line names a file nobody knew of before. The watch that reads them takes this
 * as a parameter, in `started-watch.cts`.
 */

import path = require('node:path');

/** A command as `child_process` was handed it. */
interface Command {
  readonly file: string;
  /** Without the program's own name. */
  readonly args: readonly string[];
  /** Whether a shell reads the file and arguments as one line. */
  readonly shell: boolean;
  /** Absolute. */
  readonly cwd: string;
  /** The `PATH` the command is looked up in. */
  readonly path: string;
  /** The Node this process runs in, which a command may name by any link to it. */
  readonly node: string;
  /** The checkout, by its real path. What a shell script outside it runs is not judged; without one, every script is. */
  readonly root?: string | undefined;
}

/** What a file is, of what tells who runs it. */
interface Kind {
  readonly executable: boolean;
  /** The file itself behind the links to it, as Node names a program. */
  readonly real: string;
  /** Its first lines, which say what runs it. */
  readonly head: string;
  /** All of it, once asked for: only the text of a script a shell runs says whether it starts Node. */
  readonly text?: string | undefined;
}

/** The files read so far, by absolute path; null where no file is there. */
type Files = ReadonlyMap<string, Kind | null>;

/** The file Node runs, or null where no file holds the code or the command does not say which. */
type Program = string | null;

/** The program, `undefined` where the command starts none; or the files to read before asking again, `whole` for their text. */
type Answer = { readonly program: Program | undefined } | { readonly unread: readonly string[]; readonly whole: readonly string[] };

/** What the rule asks of the files, while it decides one command. */
interface Reads {
  look(file: string): Kind | null;
  /** `undefined` until it was read. */
  text(file: string): string | undefined;
  /** The shell scripts met so far: one that runs itself is judged once. */
  readonly judged: Set<string>;
}

/** The Node program `command` starts. */
function programOf(command: Command, files: Files): Answer {
  const unread = new Set<string>();
  const whole = new Set<string>();
  const program = commandProgram(command, {
    // An unread file counts as absent only until the answer is thrown away for it.
    look(file) {
      const kind = files.get(file);
      if (kind === undefined) unread.add(file);
      return kind ?? null;
    },
    text(file) {
      const text = files.get(file)?.text;
      if (text === undefined) whole.add(file);
      return text;
    },
    judged: new Set(),
  });
  return unread.size > 0 || whole.size > 0 ? { unread: [...unread], whole: [...whole] } : { program };
}

/**
 * One command: the Node program it is, or `null` where it was handed one, as in
 * `env node main.js`. The other program may run it, and which file it then runs
 * is not said. `git checkout node` is kept too, which runs a test and skips none.
 */
function commandProgram(command: Command, reads: Reads): Program | undefined {
  if (command.shell) return lineProgram([command.file, ...command.args].join(' '), command, reads);
  const program = nodeProgram(command, reads);
  // A shell handed a line runs that line, which was judged whole.
  if (program !== undefined || (isShell(command.file) && shellLine(command.args) !== undefined)) return program;
  return command.args.some((word) => /^PATH=/i.test(word) || (!word.startsWith('-') && nodeProgram({ ...command, file: word, args: [] }, reads) !== undefined))
    ? null
    : undefined;
}

/** Node's options whose value is the next argument, which is no program. */
const TAKES_A_VALUE = new Set([
  '-r', '--require', '--import', '--loader', '--experimental-loader', '-C', '--conditions', '--env-file',
  '--env-file-if-exists', '--input-type', '--title', '--disable-warning', '--unhandled-rejections',
]);

/** Node's options that take none. One in neither list may take the next argument, so what follows it is not named. */
const TAKES_NONE = new Set([
  '--enable-source-maps', '--expose-gc', '--inspect', '--inspect-brk', '--inspect-wait', '--preserve-symlinks', '--preserve-symlinks-main',
  '--no-warnings', '--no-deprecation', '--trace-warnings', '--trace-deprecation', '--trace-uncaught', '--throw-deprecation', '--pending-deprecation',
  '--experimental-vm-modules', '--experimental-strip-types', '--no-strip-types', '--experimental-transform-types', '--watch',
]);

/** Node's options that run something other than one file: code on the command line, a package's script, a set of tests. */
const INLINE = /^(?:-e|-p|-pe|--eval|--print|--run|--test)(?:=|$)/;

const NODE = /^node(?:js)?(?:\.exe)?$/i;

/** The commands that are Node programs wherever they come from: a version manager's stand-in for one is a program of its own. */
const MANAGER = /^(?:npm|npx|yarn|pnpm|pnpx|corepack)(?:\.cmd|\.exe)?$/i;

/** The Node program the command itself is, whatever it was handed. */
function nodeProgram(command: Command, reads: Reads): Program | undefined {
  const file = found(command, reads);
  if (NODE.test(path.basename(file ?? command.file)) || (file !== undefined && realPath(file, reads) === realPath(command.node, reads))) return mainOf(command, reads);
  const program = file === undefined ? undefined : isShell(file) ? shellProgram(command, reads) : scriptProgram(file, command, reads);
  return program === undefined && MANAGER.test(path.basename(command.file)) ? null : program;
}

/** What a shell runs: a line, or the first of its arguments that is a file. With neither, or told so by `-s`, it reads its input. */
function shellProgram(command: Command, reads: Reads): Program | undefined {
  const { args, cwd } = command;
  const line = shellLine(args);
  if (line !== undefined) return lineProgram(line, command, reads);
  const script = args.filter((arg) => !arg.startsWith('-')).map((arg) => path.resolve(cwd, arg)).find(reads.look);
  return script === undefined || args.some((arg) => /^-[a-z]*s[a-z]*$/.test(arg)) ? null : shellScript(script, command, reads);
}

/** A call of Node in a shell's script: by name, by a path to it, or by a variable named for it. */
const CALLS_NODE = /(?:^|[\s"'`/\\(;&|${])node(?:js)?(?:\.exe)?["'}]*(?=[\s:;&|)`]|$)/im;

/** What a package manager's launcher hands its own arguments to, from the launcher's directory. */
const LAUNCHED = /(?:\$basedir|%~?dp0%?)[\\/]([^"\s]+)"\s+(?:"\$@"|%\*)/;

/** The program a shell's script runs: the one a launcher names, else `null` where a line of it may start Node. */
function shellScript(file: string, command: Command, reads: Reads): Program | undefined {
  if (reads.judged.has(file)) return undefined;
  reads.judged.add(file);
  const script = reads.text(file)?.replace(/^[ \t]*#.*$/gm, '');
  if (script === undefined) return undefined;
  const launched = LAUNCHED.exec(script)?.[1];
  if (launched !== undefined) {
    const target = path.resolve(path.dirname(file), launched.replaceAll('\\', '/'));
    if (CALLS_NODE.test(script)) return realPath(target, reads);
    return reads.look(target) === null ? null : scriptProgram(target, command, reads);
  }
  if (CALLS_NODE.test(script)) return null;
  return command.root === undefined || isInside(command.root, realPath(file, reads)) ? lineProgram(script, command, reads) : undefined;
}

/** The program behind a file that is a script: `undefined` for one that does not run Node. */
function scriptProgram(file: string, command: Command, reads: Reads): Program | undefined {
  const { real, head } = reads.look(file)!;
  const [runner, ...args] = /^#!\s*(?:\S*\/env\s+(?:(?:-\S+|\w+=\S*)\s+)*)?(\S.*)/.exec(head)?.[1]!.trim().split(/\s+/) ?? [];
  // A POSIX system hands a text that names no runner to a shell.
  if (runner === undefined ? /\.(?:cmd|bat)$/i.test(file) || (!WINDOWS && head !== '' && !head.includes('\0')) : isShell(runner)) return shellScript(file, command, reads);
  return runner === undefined || commandProgram({ ...command, file: runner, args, shell: false }, reads) === undefined ? undefined : real;
}

const WINDOWS = path.sep === '\\';

/** A piece of a shell line that is read as it stands: blanks, what ends a command, or a word. Quotes are read where nothing in them expands. */
const PIECE = WINDOWS
  ? /[ \t]+|(\r?\n|&&|\|\||[;|&])|((?:[\w@%+=:,.\\/~-]|"[^"]*")+)/y
  : /[ \t]+|(\r?\n|&&|\|\||[;|&])|((?:[\w@%+=:,./~^-]|'[^']*'|"[^"$`\\]*")+)/y;

/** What a shell does itself and starts nothing for, whatever it is handed. */
const SILENT = new Set([':', 'echo', 'exit', 'false', 'printf', 'pwd', 'set', 'test', 'true', 'umask', 'wait']);

/** What changes the meaning of the names after it, and may be a file on `PATH` as well. */
const CHANGES_NAMES = new Set(['alias', 'cd']);

/**
 * Whether a shell's text may start Node: `null`, never which program, for only
 * the shell can read its own text. It may unless every command in it is a file
 * found here that starts none, written with nothing a shell expands, assigns
 * or redirects.
 */
function lineProgram(line: string, command: Command, reads: Reads): null | undefined {
  const commands = commandsOf(line);
  return commands === null || commands.some(([file, ...args]) => {
    if (file === undefined) return false;
    if (SILENT.has(file)) return args.some((word) => /^PATH=/i.test(word));
    const called = { ...command, file, args, shell: false };
    return CHANGES_NAMES.has(file) || found(called, reads) === undefined || commandProgram(called, reads) !== undefined;
  }) ? null : undefined;
}

/** The words of each command in a shell's text, or null where it holds anything a shell does more with than read. */
function commandsOf(line: string): string[][] | null {
  if (WINDOWS && /%(?:\w+%|[~*\d])/.test(line)) return null;
  const commands: string[][] = [[]];
  for (PIECE.lastIndex = 0; PIECE.lastIndex < line.length;) {
    const piece = PIECE.exec(line);
    if (piece === null) return null;
    const [, end, word] = piece;
    const words = commands.at(-1)!;
    if (end !== undefined) commands.push([]);
    if (word === undefined) continue;
    if (word.startsWith('~') || (words.length === 0 && /^\w+=/.test(word))) return null;
    words.push(word.replace(/'([^']*)'|"([^"]*)"/g, '$1$2'));
  }
  return commands;
}

/** The program among Node's own arguments: the first that is neither an option nor may be an option's value. */
function mainOf({ args, cwd }: Command, reads: Reads): Program {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    const next = args[index + 1];
    if (INLINE.test(arg) || arg === '-' || arg === 'inspect') return null;
    if (arg === '--') return next === undefined ? null : asRun(path.resolve(cwd, next), reads);
    if (!arg.startsWith('-')) return asRun(path.resolve(cwd, arg), reads);
    if (TAKES_A_VALUE.has(arg)) index += 1;
    else if (!arg.includes('=') && !TAKES_NONE.has(arg) && next?.startsWith('-') === false) return null;
  }
  return null;
}

/**
 * The file Node opens for `asked`, which may leave the extension out; `asked` itself where there is none.
 * What a directory runs is its manifest's to say, and is not named.
 */
function asRun(asked: string, reads: Reads): Program {
  const file = ['', '.js', '.json'].map((end) => asked + end).find(reads.look);
  return file === undefined && reads.look(`${asked}/package.json`) ? null : realPath(file ?? (reads.look(`${asked}/index.js`) ? `${asked}/index.js` : asked), reads);
}

/** The file a command's name means, looked up as the system does. */
function found({ file, cwd, path: searched }: Command, reads: Reads): string | undefined {
  const ends = path.sep === '\\' ? ['', '.exe', '.cmd', '.bat'] : [''];
  const places = /[\\/]/.test(file) ? [path.resolve(cwd, file)] : searched.split(path.delimiter).map((place) => path.resolve(cwd, place, file));
  return places.flatMap((place) => ends.map((end) => place + end)).find((place) => reads.look(place)?.executable);
}

/** The path as given where nothing is there. */
function realPath(file: string, reads: Reads): string {
  return reads.look(file)?.real ?? file;
}

function isInside(directory: string, file: string): boolean {
  const way = path.relative(directory, file);
  return way !== '..' && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way);
}

function isShell(file: string): boolean {
  return /^(?:(?:ba|da|z|k|c|tc|fi)?sh|cmd\.exe)$/i.test(path.basename(file));
}

/** The line a shell was handed after `-c`, or `/c` on Windows, where Node wraps it in quotes. */
function shellLine(args: readonly string[]): string | undefined {
  const at = args.findIndex((arg) => /^(?:-[a-z]*c|\/c)$/i.test(arg));
  const line = at === -1 ? undefined : args[at + 1];
  return line === undefined || args[at] !== '/c' ? line : line.replace(/^"([\s\S]*)"$/, '$1');
}

export = { programOf };
