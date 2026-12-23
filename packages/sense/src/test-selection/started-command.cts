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
}

/** What a file is, of what tells who runs it. */
interface Kind {
  readonly executable: boolean;
  /** The file itself behind the links to it, as Node names a program. */
  readonly real: string;
  /** Its first lines: a package manager's shim says within them what it runs. */
  readonly head: string;
}

/** The files read so far, by absolute path; null where no file is there. */
type Files = ReadonlyMap<string, Kind | null>;

/** The file Node runs, or null where no file holds the code or the command does not say which. */
type Program = string | null;

/** The program, `undefined` where the command starts none; or the files to read before asking again. */
type Answer = { readonly program: Program | undefined } | { readonly unread: readonly string[] };

type Look = (file: string) => Kind | null;

/** The Node program `command` starts. */
function programOf(command: Command, files: Files): Answer {
  const unread = new Set<string>();
  // An unread file counts as absent only until the answer is thrown away for it.
  const look: Look = (file) => {
    const kind = files.get(file);
    if (kind === undefined) unread.add(file);
    return kind ?? null;
  };
  const program = command.shell
    ? lineProgram([command.file, ...command.args].join(' '), command, look)
    : nodeProgram(command, look);
  if (unread.size > 0) return { unread: [...unread] };
  return { program: program === undefined && !command.shell ? handedNode(command) : program };
}

/**
 * `null` where Node is an argument of another program, as in `env node main.js`: that program may run it,
 * and which file it then runs is not said. `git checkout node` is kept too, which runs a test and skips none.
 */
function handedNode({ args, node }: Command): null | undefined {
  return args.some((arg) => arg === node || NODE.test(path.basename(arg))) ? null : undefined;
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

function nodeProgram(command: Command, look: Look): Program | undefined {
  const { file: asked, args, node } = command;
  const file = found(command, look);
  if (file === undefined) return NODE.test(path.basename(asked)) ? mainOf(command, look) : undefined;
  if (isShell(file)) {
    const line = shellLine(args);
    return line === undefined ? undefined : lineProgram(line, command, look);
  }
  if (NODE.test(path.basename(file)) || realPath(file, look) === realPath(node, look)) return mainOf(command, look);
  return scriptProgram(file, command, look);
}

/** The program behind a file that is a script: `undefined` for one Node does not run, a shell's own script among them. */
function scriptProgram(file: string, command: Command, look: Look): Program | undefined {
  const { real, head } = look(file)!;
  // A shim runs Node on a path from its own directory: `"$basedir/../tool/cli.js"`, or `"%dp0%\..\tool\cli.js"`.
  const shimmed = /(?:\$basedir|%~?dp0%?)[\\/]([^"\s]+\.[cm]?js)"/.exec(head)?.[1];
  if (shimmed !== undefined) return realPath(path.resolve(path.dirname(file), shimmed.replaceAll('\\', '/')), look);
  const runner = /^#!\s*(?:\S*\/env\s+(?:(?:-\S+|\w+=\S*)\s+)*)?(\S+)/.exec(head)?.[1];
  if (runner === undefined || isShell(runner)) return undefined;
  if (NODE.test(path.basename(runner))) return real;
  return nodeProgram({ ...command, file: runner, args: [] }, look) === undefined ? undefined : real;
}

/**
 * The first word of each command in a shell line, past what may stand before it: keywords, variables set
 * for it, redirections, and the commands that run another.
 */
const CALLED = /(?:^|[;|(`\n]|(?<![<>])&(?!>))\s*(?:(?:if|then|elif|else|while|until|do|exec|command|env|nohup|time|xargs|!|\{|\w+=\S*|\d*[<>]+&?\s*[^\s;&|]+)\s+)*["']?([^\s;&|()<>`"']+)/g;

/** What a shell does itself that starts nothing. `eval`, `.`, `source` and `trap` run a text of their own, and are not here. */
const SHELL_ITSELF = /^(?:\w+=.*|:|\[\[?|\]\]?|\}|break|cd|continue|do|done|echo|else|esac|exit|export|false|fi|for|popd|printf|pushd|pwd|read|return|set|shift|test|then|true|ulimit|umask|unset|wait)$/;

/**
 * Whether a shell line may start Node: `null`, for it is never said which
 * program, as only the shell can read its own line. It may unless each command
 * in it is the shell's own or a file found here that Node does not run, and no
 * word of it starts Node. A line that sets `PATH` or changes directory finds
 * its files elsewhere.
 */
function lineProgram(line: string, command: Command, look: Look): null | undefined {
  if (/\bPATH=/i.test(line)) return null;
  const called = [...line.matchAll(CALLED)].map((match) => match[1]!);
  const moves = called.some((file) => file === 'cd' || file === 'pushd' || file === 'popd');
  const known = (file: string): boolean => SHELL_ITSELF.test(file)
    || (!(moves && /[\\/]/.test(file) && !path.isAbsolute(file)) && found({ ...command, file }, look) !== undefined);
  const starts = (file: string): boolean => nodeProgram({ ...command, file, args: [] }, look) !== undefined;
  const words = new Set(line.split(/[\s;&|()<>"'`{}]+/).filter((word) => word !== ''));
  return called.every(known) && ![...words].some(starts) ? undefined : null;
}

/** The program among Node's own arguments: the first that is neither an option nor may be an option's value. */
function mainOf({ args, cwd }: Command, look: Look): Program {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    const next = args[index + 1];
    if (INLINE.test(arg) || arg === '-' || arg === 'inspect') return null;
    if (arg === '--') return next === undefined ? null : asRun(path.resolve(cwd, next), look);
    if (!arg.startsWith('-')) return asRun(path.resolve(cwd, arg), look);
    if (TAKES_A_VALUE.has(arg)) index += 1;
    else if (!arg.includes('=') && !TAKES_NONE.has(arg) && next?.startsWith('-') === false) return null;
  }
  return null;
}

/**
 * The file Node opens for `asked`, which may leave the extension out; `asked` itself where there is none.
 * What a directory runs is its manifest's to say, and is not named.
 */
function asRun(asked: string, look: Look): Program {
  const file = ['', '.js', '.json'].map((end) => asked + end).find(look);
  return file === undefined && look(`${asked}/package.json`) ? null : realPath(file ?? (look(`${asked}/index.js`) ? `${asked}/index.js` : asked), look);
}

/** The file a command's name means, looked up as the system does. */
function found({ file, cwd, path: searched }: Command, look: Look): string | undefined {
  const ends = path.sep === '\\' ? ['', '.exe', '.cmd', '.bat'] : [''];
  const places = /[\\/]/.test(file) ? [path.resolve(cwd, file)] : searched.split(path.delimiter).map((place) => path.resolve(cwd, place, file));
  return places.flatMap((place) => ends.map((end) => place + end)).find((place) => look(place)?.executable);
}

/** The path as given where nothing is there. */
function realPath(file: string, look: Look): string {
  return look(file)?.real ?? file;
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

export = { programOf };
