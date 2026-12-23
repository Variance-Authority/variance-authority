/**
 * The Node programs one test file starts, seen from the process it runs in.
 *
 * Nothing follows a started process, so the record holds that one was started:
 * by which module, and which program. A runner installs the watch before it
 * loads a test file and takes what it saw as it writes the file's journal.
 *
 * `spawn`, `execFile`, `exec` and `fork` all pass `ChildProcess.prototype.spawn`;
 * the three synchronous ones are wrapped where the module exports them.
 *
 * Not seen: a start before the watch (a global setup's, a configuration's), one
 * from another worker thread, and Node started by a program of another kind.
 * One file, because the fold loads it from source under Vitest, where one
 * CommonJS source cannot require another.
 */

import childProcess = require('node:child_process');
import fs = require('node:fs');
import nodeModule = require('node:module');
import path = require('node:path');
import url = require('node:url');
import type { StartedProgram } from './started-programs.js';

/** One start: the files on its stack, nearest first, and the program, all absolute. */
interface Start {
  readonly stack: readonly string[];
  readonly program: string | null;
  /** The process, until it has ended. */
  readonly child?: { readonly pid?: number | undefined; readonly exitCode: number | null; readonly signalCode: string | null };
}

/** What a start's options may hold, of what the watch reads. */
interface Options {
  readonly cwd?: string | URL | undefined;
  readonly env?: NodeJS.ProcessEnv | undefined;
  readonly shell?: boolean | string | undefined;
}

/**
 * Who is watching. A process can hold two: `file` is a runner's, over the test
 * file it loads, and `worker` a Playwright worker's, over every spec it runs.
 */
type Watcher = 'file' | 'worker';

/** What the wrappers write to, and how they come off. */
interface Open {
  readonly starts: Map<Watcher, Map<string, Start>>;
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

/**
 * Watch what this process starts from here, until {@link take}. A file whose
 * tests were all skipped never takes its own, so what it left is dropped here.
 */
function install(watcher: Watcher): void {
  const open = host[OPEN] ??= wrapStarts();
  open.starts.set(watcher, new Map());
}

function wrapStarts(): Open {
  const starts: Open['starts'] = new Map();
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
      return [String(command), args, name === 'execSync' ? { ...options, shell: options.shell ?? true } : options];
    })),
  ];
  nodeModule.syncBuiltinESMExports();
  return {
    starts,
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
  let programs: (string | null)[];
  try {
    const [file, args, { cwd, env = process.env, shell }] = read();
    const command = {
      cwd: cwd instanceof URL ? url.fileURLToPath(cwd) : cwd ?? process.cwd(),
      path: env['PATH'] ?? env['Path'] ?? process.env['PATH'] ?? '',
    };
    programs = shell
      ? linePrograms([file, ...args].join(' '), command)
      : nodePrograms({ ...command, file, args });
  } catch {
    // A command nothing could be read from is Node's to refuse. Until then it may be one that starts Node.
    programs = [null];
  }
  if (programs.length === 0) return;
  const stack = filesUnder(from);
  for (const program of programs) {
    const child = owner instanceof childProcess.ChildProcess ? { child: owner } : {};
    for (const held of open.starts.values()) held.set(JSON.stringify([stack, program]), { stack, program, ...child });
  }
}

/**
 * What was started since the last answer, named against `root`; none where nobody watched.
 *
 * A process still running is answered again next time: a worker's next spec may
 * be the one that asks it something.
 */
function drain(watcher: Watcher, root: string, testFile: string): StartedProgram[] | undefined {
  const starts = host[OPEN]?.starts.get(watcher);
  if (starts === undefined) return undefined;
  const real = realPath(root);
  const own = inside(real, realPath(testFile)) ?? testFile;
  const named = [...starts.values()].map(({ stack, program }) => ({
    caller: stack.flatMap((file) => inside(real, file) ?? []).find((file) => !file.split('/').includes('node_modules')) ?? own,
    program: program === null ? null : namedFrom(real, program),
  }));
  for (const [key, { child }] of starts) {
    if (child?.pid === undefined || child.exitCode !== null || child.signalCode !== null) starts.delete(key);
  }
  return named;
}

/** What {@link drain} answers, and the end of the watch. */
function take(watcher: Watcher, root: string, testFile: string): StartedProgram[] | undefined {
  const named = drain(watcher, root, testFile);
  const open = host[OPEN];
  if (open?.starts.delete(watcher) === true && open.starts.size === 0) open.close();
  return named;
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

/** The files on the stack under `from`, nearest first. */
function filesUnder(from: Starter): string[] {
  const limit = Error.stackTraceLimit;
  Error.stackTraceLimit = STACK_FRAMES;
  const at: { stack?: unknown } = {};
  Error.captureStackTrace(at, from);
  // Read as text, which is what a runner maps back to the source it built from.
  const { stack } = at;
  Error.stackTraceLimit = limit;
  const files = String(stack).split('\n').flatMap((line) => {
    const file = /(?:\(|at )(?:async )?((?:file:\/\/|\/|[A-Za-z]:[\\/]).*?)(?:\?[^:]*)?:\d+:\d+\)?\s*$/.exec(line)?.[1];
    return file === undefined ? [] : [realPath(file.startsWith('file:') ? url.fileURLToPath(file) : file)];
  });
  return [...new Set(files)];
}

/** A program as a record names it: see `StartedProgram`. */
function namedFrom(root: string, file: string): string | null {
  const spelled = file.split(path.sep).join('/');
  const installed = spelled.lastIndexOf('/node_modules/');
  return installed === -1 ? inside(root, file) ?? null : spelled.slice(installed + 1);
}

function inside(root: string, file: string): string | undefined {
  const named = path.relative(root, file);
  return named === '' || named === '..' || named.startsWith(`..${path.sep}`) || path.isAbsolute(named)
    ? undefined
    : named.split(path.sep).join('/');
}

/** Where a run's starts are written: beside its run directory, every file of which is read as a journal. */
function startedDirectory(runDirectory: string): string {
  return `${runDirectory}-started`;
}

/** Take what `testFile` started and write it, an empty list too: a file nobody watched is the one with none. */
function handOver(runDirectory: string, stamp: string, root: string, testFile: string): void {
  const seen = take('file', root, testFile);
  if (seen === undefined) return;
  const directory = startedDirectory(runDirectory);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(`${directory}/${stamp}.json`, JSON.stringify({ file: testFile, started: seen }));
}

/** Every start a run wrote, by test file; two projects that ran one file add up. */
function readStarted(runDirectory: string): ReadonlyMap<string, readonly StartedProgram[]> {
  const directory = startedDirectory(runDirectory);
  const byFile = new Map<string, StartedProgram[]>();
  for (const entry of fs.existsSync(directory) ? fs.readdirSync(directory) : []) {
    const { file, started: seen } = JSON.parse(fs.readFileSync(`${directory}/${entry}`, 'utf8')) as { file: string; started: StartedProgram[] };
    byFile.set(file, [...byFile.get(file) ?? [], ...seen]);
  }
  return byFile;
}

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

export = { nodePrograms, linePrograms, install, drain, take, handOver, readStarted, startedDirectory };
