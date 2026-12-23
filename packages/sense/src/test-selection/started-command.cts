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
import shellWords = require('@variance-authority/core/words');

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
}

/** What a file is, of what tells who runs it. */
interface Kind {
  readonly executable: boolean;
  /** The file itself behind the links to it, as Node names a program. */
  readonly real: string;
  /** Its first lines, which say what runs it. */
  readonly head: string;
  /** All of it, once asked for: a launcher names its program anywhere in its text. */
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
  /** The scripts met so far: one that names itself as what runs it is judged once. */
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
 * One command: the Node program it is, or `null` where it hands other programs
 * text that names Node, as in `timeout 5 node main.js`. Which file runs is then
 * theirs to say. `git checkout node` is kept too, which runs a test and skips none.
 */
function commandProgram(command: Command, reads: Reads): Program | undefined {
  if (command.shell) return lineProgram([command.file, ...command.args].join(' '), command, reads);
  const program = nodeProgram(command, reads);
  return program === undefined && command.args.some((arg) => NAMES_NODE.test(arg)) ? null : program;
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

const NODE_NAME = 'node(?:js|[\\d.]+)?';
const MANAGER_NAME = 'npm|npx|yarn|pnpm|pnpx|corepack';

const NODE = new RegExp(`^${NODE_NAME}(?:\\.exe)?$`, 'i');

/** The commands that are Node programs wherever they come from: a version manager's stand-in for one is a program of its own. */
const MANAGER = new RegExp(`^(?:${MANAGER_NAME})(?:\\.cmd|\\.exe)?$`, 'i');

/** The Node program the command itself is, whatever it was handed. */
function nodeProgram(command: Command, reads: Reads): Program | undefined {
  const file = found(command, reads);
  if (NODE.test(path.basename(file ?? command.file)) || (file !== undefined && realPath(file, reads) === realPath(command.node, reads))) return mainOf(command, reads);
  const program = isShell(command.file) ? shellProgram(command, reads) : file === undefined ? undefined : scriptProgram(file, command, reads);
  return program === undefined && MANAGER.test(path.basename(command.file)) ? null : program;
}

/**
 * What a shell runs: a line or a script among its arguments, whichever option
 * hands it over. Handed options alone, it reads its input.
 */
function shellProgram(command: Command, reads: Reads): null | undefined {
  const { args } = command;
  if (args.every((arg) => arg.startsWith('-'))) return null;
  // Node wraps the line it hands to `cmd /c` in quotes.
  const lines = args.some((arg) => /^\/c$/i.test(arg)) ? args.map((arg) => arg.replace(/^"([\s\S]*)"$/, '$1')) : args;
  return lines.some((line) => lineProgram(line, command, reads) === null || scriptStarts(line, command, reads)) ? null : undefined;
}

/** Node or a package manager named in a text: by name, by a path to it, or by a variable named for it. `node:fs` names a module. */
const NAMES_NODE = new RegExp([
  /(?:^|:-|[\s"'`/\\(;&|${=!@,[])/.source,
  `(?:${NODE_NAME}|${MANAGER_NAME})`,
  /(?:\.exe|\.cmd)?["'}]*(?=:-|\\\r?\n|[\s;&|)`<>,\]]|$)/.source,
].join(''), 'im');

/** A line that has its shell read a file, as `. ./steps.sh` does. */
const SOURCES = /(?:^|[;&|({\n])\s*(?:\.|source)\s/;

/** What ends a word of a shell's line outside quotes: a space, or an operator. */
const ENDS = /[\s`;&|()<>]/;

/**
 * Whether a shell's line may start Node: `null`, never which program, for only
 * the shell can read its own text. It may where the text names Node, or where a
 * word of it is a program Node runs, or a script or a line it hands to a shell,
 * or where a quote is left open, as in a comment, and its words cannot be told.
 */
function lineProgram(line: string, command: Command, reads: Reads): null | undefined {
  if (NAMES_NODE.test(line)) return null;
  let words: readonly string[];
  try {
    // A Windows shell parts a path with a backslash, and escapes nothing with it.
    words = shellWords.wordsOf(WINDOWS_SHELL.test(path.basename(command.file)) ? line.replaceAll('\\', '/') : line, ENDS);
  } catch {
    return null;
  }
  const scripts = SOURCES.test(line) || words.some(isShell);
  return words.some((word) => !isShell(word) && (nodeProgram({ ...command, file: word, args: [] }, reads) !== undefined
    || (scripts && (scriptStarts(word, command, reads) || (/\s/.test(word) && lineProgram(word, command, reads) === null))))) ? null : undefined;
}

/** Whether a file handed to a shell, which need not be executable, may start Node. */
function scriptStarts(asked: string, command: Command, reads: Reads): boolean {
  const file = path.resolve(command.cwd, asked);
  return reads.look(file) !== null && scriptProgram(file, command, reads) !== undefined;
}

/** What a package manager's launcher hands its own arguments to, from the launcher's directory. */
const LAUNCHED = /(?:\$basedir|%~?dp0%?)[\\/]([^"\s]+)"\s+(?:"\$@"|%\*)/;

/** Where a package manager writes its launchers. A script written by hand may start more than the program it hands its arguments to. */
const GENERATED = /[\\/]node_modules[\\/]\.bin[\\/][^\\/]+$/;

/** The program a shell's script runs: the one a generated launcher names, else `null` where its text names Node. */
function shellScript(file: string, command: Command, reads: Reads): Program | undefined {
  const script = reads.text(file)?.replace(/^[ \t]*#.*$/gm, '');
  if (script === undefined) return undefined;
  const launched = GENERATED.test(file) ? LAUNCHED.exec(script)?.[1] : undefined;
  if (launched === undefined) return NAMES_NODE.test(script) ? null : undefined;
  const target = path.resolve(path.dirname(file), launched.replaceAll('\\', '/'));
  if (NAMES_NODE.test(script)) return realPath(target, reads);
  return reads.look(target) === null ? null : scriptProgram(target, command, reads);
}

/** The program behind a file that is a script: `undefined` for one that does not run Node. */
function scriptProgram(file: string, command: Command, reads: Reads): Program | undefined {
  if (reads.judged.has(file)) return undefined;
  reads.judged.add(file);
  const { real, head } = reads.look(file)!;
  const [runner, ...args] = /^#!\s*(?:\S*\/env\s+(?:-S\s*)?(?:(?:-\S+|\w+=\S*)\s+)*)?(\S.*)/.exec(head)?.[1]!.trim().split(/\s+/) ?? [];
  // A POSIX system hands a text that names no runner to a shell.
  if (runner === undefined ? /\.(?:cmd|bat)$/i.test(file) || (!WINDOWS && head !== '' && !head.includes('\0')) : isShell(runner)) return shellScript(file, command, reads);
  return runner === undefined || commandProgram({ ...command, file: runner, args, shell: false }, reads) === undefined ? undefined : real;
}

const WINDOWS = path.sep === '\\';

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

const WINDOWS_SHELL = /^(?:cmd|powershell|pwsh)(?:\.exe)?$/i;

function isShell(file: string): boolean {
  return /^(?:(?:a|ba|da|z|k|c|tc|fi|pw)?sh|powershell|cmd)(?:\.exe)?$/i.test(path.basename(file));
}

export = { programOf };
