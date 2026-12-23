// compass: variance-authority.reach.crossings
/**
 * The Node programs one test file starts, seen from the process it runs in.
 *
 * Nothing follows a started process, so the record holds that one was started:
 * by which module, and which program. A runner installs the watch before it
 * loads a test file and hands over what it saw as it writes the file's journal.
 *
 * `spawn`, `execFile`, `exec` and `fork` all pass `ChildProcess.prototype.spawn`;
 * the three synchronous ones are wrapped where the module exports them.
 *
 * Not seen: a start before the watch (a global setup's, a configuration's), one
 * from another worker thread, and Node started by a program of another kind.
 * One file, because this repository's Vitest runs it from source, where Node
 * answers its `require` and finds no `./x.cjs` beside an `x.cts`.
 */

import childProcess = require('node:child_process');
import fs = require('node:fs');
import nodeModule = require('node:module');
import path = require('node:path');
import url = require('node:url');

/** One start as the watch hands it over: the stack it was made from, as text, and the absolute path of the program. */
interface SeenStart {
  readonly stack: string;
  readonly program: Program;
}

interface Start extends SeenStart {
  /** The processes it made that may still be running. */
  readonly children: Set<childProcess.ChildProcess>;
}

/** What a start's options may hold, of what the watch reads. */
interface Options {
  readonly cwd?: string | URL | undefined;
  readonly env?: NodeJS.ProcessEnv | undefined;
  readonly shell?: boolean | string | undefined;
}

/**
 * Who is watching: `worker` a Playwright worker, over every spec it runs, and
 * any other the run directory of a runner, over the test file it loads. A test
 * file may itself record a run, so one process can hold several.
 */
type Watcher = string;

/** What one watcher saw since it last asked. */
interface Watch {
  readonly starts: Map<string, Start>;
  /** Called after each start once the file was handed over: a hook of the test file may run after the recorder's. */
  late?: () => void;
}

/** What the wrappers write to, and how they come off. */
interface Open {
  readonly watches: Map<Watcher, Watch>;
  close(): void;
}

/**
 * Where the open watches are kept: on the module every start goes through. Jest
 * evaluates this file once per test file, and each evaluation is handed that same module.
 */
const OPEN = Symbol.for('variance-authority.test-selection.started');
const host = childProcess as typeof childProcess & { [OPEN]?: Open };

const SYNCHRONOUS = ['spawnSync', 'execFileSync', 'execSync'] as const;

/** Deep enough that a start made well inside a package still shows the repository module that asked for it. */
const STACK_FRAMES = 200;

/** Watch what this process starts from here. The watch over the run's file before this one ends. */
function install(watcher: Watcher): void {
  end(watcher);
  const open = host[OPEN] ??= wrapStarts();
  open.watches.set(watcher, { starts: new Map() });
}

/** The last watch to end takes the wrappers off: Jest tears down the realm they were made in. */
function end(watcher: Watcher): void {
  const open = host[OPEN];
  open?.watches.delete(watcher);
  if (open?.watches.size === 0) open.close();
}

function wrapStarts(): Open {
  const watches: Open['watches'] = new Map();
  const restores = [
    wrapped(childProcess.ChildProcess.prototype as unknown as Record<'spawn', Starter>, 'spawn', (options) => {
      const { file, args, envPairs, cwd } = options as { file: string; args?: readonly string[]; envPairs?: readonly string[]; cwd?: string };
      const env = envPairs && Object.fromEntries(envPairs.map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]));
      // The first argument is the program's own name, which the system puts there.
      return [file, (args ?? []).slice(1), { cwd, env }];
    }),
    ...SYNCHRONOUS.map((name) => wrapped(childProcess as unknown as Record<string, Starter>, name, (command, ...rest) => {
      const args = Array.isArray(rest[0]) ? rest[0] as readonly string[] : [];
      const options = (rest.find((one) => typeof one === 'object' && one !== null && !Array.isArray(one)) ?? {}) as Options;
      return [String(command), args, name === 'execSync' ? { ...options, shell: options.shell || true } : options];
    })),
  ];
  nodeModule.syncBuiltinESMExports();
  return {
    watches,
    close() {
      delete host[OPEN];
      for (const restore of restores) restore();
      nodeModule.syncBuiltinESMExports();
    },
  };
}

/** Write one call down for every open watch, where the command starts Node. */
function note(from: Starter, owner: unknown, read: () => [string, readonly string[], Options]): void {
  const open = host[OPEN];
  if (open === undefined) return;
  let program: Program | undefined;
  try {
    const [file, args, { cwd, env = process.env, shell }] = read();
    const command = {
      cwd: cwd instanceof URL ? url.fileURLToPath(cwd) : cwd ?? process.cwd(),
      path: env['PATH'] ?? env['Path'] ?? process.env['PATH'] ?? '',
    };
    program = shell
      ? lineProgram([file, ...args].join(' '), command)
      : nodeProgram({ ...command, file, args });
  } catch {
    // A command nothing could be read from is Node's to refuse. Until then it may be one that starts Node.
    program = null;
  }
  if (program === undefined) return;
  const stack = stackUnder(from);
  const key = JSON.stringify([stack, program]);
  for (const { starts, late } of open.watches.values()) {
    const start = starts.get(key) ?? { stack, program, children: new Set() };
    if (owner instanceof childProcess.ChildProcess) start.children.add(owner);
    starts.set(key, start);
    late?.();
  }
}

/**
 * What was started since the last answer. None where nobody watched.
 *
 * A process still running is answered again next time: a worker's next spec may
 * be the one that asks it something.
 */
function drain(watcher: Watcher): readonly SeenStart[] {
  const starts = host[OPEN]?.watches.get(watcher)?.starts ?? new Map<string, Start>();
  const seen = [...starts.values()];
  for (const [key, { children }] of starts) {
    for (const child of children) if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) children.delete(child);
    if (children.size === 0) starts.delete(key);
  }
  return seen;
}

type Starter = (this: unknown, ...given: unknown[]) => unknown;

/**
 * Put a wrapper that notes each call over `owner[name]`; the answer puts it back.
 * The wrapper asks who watches at the call, because a module that took it as its
 * own import keeps it past the file it was installed for.
 */
function wrapped<Name extends string>(
  owner: Record<Name, Starter>,
  name: Name,
  read: (...given: unknown[]) => [string, readonly string[], Options],
): () => void {
  const original = owner[name];
  const watched: Starter = function (...given) {
    note(watched, this, () => read(...given));
    return Reflect.apply(original, this, given);
  };
  Object.defineProperties(watched, { name: { value: original.name }, length: { value: original.length } });
  owner[name] = watched as Record<Name, Starter>[Name];
  return () => {
    // A test's own replacement of it stays the test's to undo.
    if (owner[name] === watched) owner[name] = original;
  };
}

/**
 * The stack under `from` as text, which is what a runner maps back to the source it built
 * from. A test's own `prepareStackTrace` may throw or answer something else;
 * the stack is then read without it.
 */
function stackUnder(from: Starter): string {
  const { stackTraceLimit, prepareStackTrace } = Error;
  const read = (): unknown => {
    const at: { stack?: unknown } = {};
    Error.captureStackTrace(at, from);
    return at.stack;
  };
  Error.stackTraceLimit = STACK_FRAMES;
  try {
    const stack = read();
    if (typeof stack === 'string') return stack;
  } catch {
    // Read again below, as Node writes it.
  } finally {
    Error.stackTraceLimit = stackTraceLimit;
  }
  Error.stackTraceLimit = STACK_FRAMES;
  (Error as { prepareStackTrace?: unknown }).prepareStackTrace = undefined;
  try {
    return String(read());
  } finally {
    Error.stackTraceLimit = stackTraceLimit;
    Error.prepareStackTrace = prepareStackTrace;
  }
}

/** Where a run's starts are written: beside its run directory, every file of which is read as a journal. */
function startedDirectory(runDirectory: string): string {
  return `${runDirectory}-started`;
}

/**
 * Write what `testFile` started, an empty list too: a file nobody watched is the
 * one with none. What it starts after this is added as it happens, until the
 * run's next file is watched or the run was read and its directory removed.
 */
function handOver(runDirectory: string, stamp: string, testFile: string): void {
  const watch = host[OPEN]?.watches.get(runDirectory);
  if (watch === undefined) return;
  const directory = startedDirectory(runDirectory);
  const written = `${directory}/${stamp}.json`;
  const write = (): void => {
    const seen = [...watch.starts.values()].map(({ stack, program }) => ({ stack, program }));
    writeFileSync(written, JSON.stringify({ file: testFile, started: seen }));
  };
  mkdirSync(directory, { recursive: true });
  write();
  watch.late = () => {
    if (existsSync(written)) write();
    else end(runDirectory);
  };
}

// Taken once: a test that replaces one of these must neither answer the watch nor count its calls.
const { closeSync, existsSync, mkdirSync, openSync, readSync, realpathSync, statSync, writeFileSync } = fs;

/** A command as `child_process` was handed it. */
interface Command {
  readonly file: string;
  /** Without the program's own name. */
  readonly args: readonly string[];
  readonly cwd: string;
  /** The `PATH` the command is looked up in. */
  readonly path: string;
}

/** The file Node runs, or null where no file holds the code or the command does not say which. */
type Program = string | null;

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

/** How much of a file is read to tell what runs it: a package manager's shim says it within its first lines. */
const HEAD_BYTES = 2048;

/** The Node program `command` starts, `undefined` where it starts none, whatever its arguments name. */
function nodeProgram(command: Command): Program | undefined {
  const { file: asked, args } = command;
  const file = found(command);
  if (file === undefined) return NODE.test(path.basename(asked)) ? mainOf(command) : undefined;
  if (isShell(file)) {
    const line = shellLine(args);
    return line === undefined ? undefined : lineProgram(line, command);
  }
  const real = realPath(file);
  if (NODE.test(path.basename(file)) || real === realPath(process.execPath)) return mainOf(command);
  return scriptProgram(file, real, command);
}

/** The program behind a file that is a script: `undefined` for one Node does not run, a shell's own script among them. */
function scriptProgram(file: string, real: string, command: Command): Program | undefined {
  const head = headOf(real);
  // A shim runs Node on a path from its own directory: `"$basedir/../tool/cli.js"`, or `"%dp0%\..\tool\cli.js"`.
  const shimmed = /(?:\$basedir|%~?dp0%?)[\\/]([^"\s]+\.[cm]?js)"/.exec(head)?.[1];
  if (shimmed !== undefined) return realPath(path.resolve(path.dirname(file), shimmed.replaceAll('\\', '/')));
  const runner = /^#!\s*(?:\S*\/env\s+(?:(?:-\S+|\w+=\S*)\s+)*)?(\S+)/.exec(head)?.[1];
  if (runner === undefined || isShell(runner)) return undefined;
  if (NODE.test(path.basename(runner))) return real;
  return nodeProgram({ ...command, file: runner, args: [] }) === undefined ? undefined : real;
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
function lineProgram(line: string, command: Omit<Command, 'file' | 'args'>): null | undefined {
  if (/\bPATH=/i.test(line)) return null;
  const called = [...line.matchAll(CALLED)].map((match) => match[1]!);
  const moves = called.some((file) => file === 'cd' || file === 'pushd' || file === 'popd');
  const known = (file: string): boolean => SHELL_ITSELF.test(file)
    || (!(moves && /[\\/]/.test(file) && !path.isAbsolute(file)) && found({ ...command, file, args: [] }) !== undefined);
  const starts = (file: string): boolean => nodeProgram({ ...command, file, args: [] }) !== undefined;
  const words = new Set(line.split(/[\s;&|()<>"'`{}]+/).filter((word) => word !== ''));
  return called.every(known) && ![...words].some(starts) ? undefined : null;
}

/** The program among Node's own arguments: the first that is neither an option nor may be an option's value. */
function mainOf({ args, cwd }: Command): Program {
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]!;
    const next = args[index + 1];
    if (INLINE.test(arg) || arg === '-' || arg === 'inspect') return null;
    if (arg === '--') return next === undefined ? null : asRun(path.resolve(cwd, next));
    if (!arg.startsWith('-')) return asRun(path.resolve(cwd, arg));
    if (TAKES_A_VALUE.has(arg)) index += 1;
    else if (!arg.includes('=') && !TAKES_NONE.has(arg) && next?.startsWith('-') === false) return null;
  }
  return null;
}

/**
 * The file Node opens for `asked`, which may leave the extension out; `asked` itself where there is none.
 * What a directory runs is its manifest's to say, and is not named.
 */
function asRun(asked: string): Program {
  const file = ['', '.js', '.json'].map((end) => asked + end).find(isFile);
  return file === undefined && isFile(`${asked}/package.json`) ? null : realPath(file ?? (isFile(`${asked}/index.js`) ? `${asked}/index.js` : asked));
}

/** The file a command's name means, looked up as the system does. */
function found({ file, cwd, path: searched }: Command): string | undefined {
  const ends = process.platform === 'win32' ? ['', '.exe', '.cmd', '.bat'] : [''];
  const places = /[\\/]/.test(file) ? [path.resolve(cwd, file)] : searched.split(path.delimiter).map((place) => path.resolve(cwd, place, file));
  return places.flatMap((place) => ends.map((end) => place + end)).find(isExecutable);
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

function isExecutable(file: string): boolean {
  return isFile(file) && (process.platform === 'win32' || (statSync(file).mode & 0o111) !== 0);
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

export = { nodeProgram, install, end, drain, handOver, startedDirectory };
