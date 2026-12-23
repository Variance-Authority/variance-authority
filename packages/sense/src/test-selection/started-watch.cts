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
 * from another worker thread, and Node started by a program of another kind
 * that was handed no text naming it.
 * Which program a command starts is `started-command.cts`'s to decide. Whoever
 * installs the watch hands that rule in; the files it asks about are read here,
 * at the start, because a test's `PATH` and its scripts may be gone after it.
 */

import childProcess = require('node:child_process');
import fs = require('node:fs');
import nodeModule = require('node:module');
import path = require('node:path');
import url = require('node:url');
import type command = require('./started-command.cjs');

type ProgramOf = typeof command.programOf;
type Command = Parameters<ProgramOf>[0];
type Files = Parameters<ProgramOf>[1];
type Kind = NonNullable<ReturnType<Files['get']>>;
type Program = string | null;

/** One start as the watch hands it over: the stack it was made from, as text, and the absolute path of the program. */
interface SeenStart {
  readonly stack: string;
  readonly program: Program;
}

/** What a start's options may hold, of what the watch reads. */
interface Options {
  readonly cwd?: string | URL | undefined;
  readonly env?: NodeJS.ProcessEnv | undefined;
  readonly shell?: boolean | string | undefined;
}

/** What one run is told of. */
interface Watch {
  /** The rule its run gave. */
  readonly programOf: ProgramOf;
  /** What was started since the watch began, by what tells two starts apart. */
  readonly starts: Map<string, SeenStart>;
  /** Adds a line to what was handed over, once something was: a hook of the test file may start a program after the recorder's. */
  add?: (line: Line) => void;
}

/** What the wrappers write to, and how they come off. */
interface Open {
  /** By run directory: a test file may itself record a run, so one process can hold several. */
  readonly watches: Map<string, Watch>;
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

/** Watch what this process starts from here, for the run of `runDirectory`. Its watch over the file before this one ends. */
function install(runDirectory: string, programOf: ProgramOf): void {
  end(runDirectory);
  const open = host[OPEN] ??= wrapStarts();
  open.watches.set(runDirectory, { programOf, starts: new Map() });
}

/** The last watch to end takes the wrappers off: Jest tears down the realm they were made in. */
function end(runDirectory: string): void {
  const open = host[OPEN];
  open?.watches.delete(runDirectory);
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

/**
 * The process as `child_process` sees it. Jest hands a test file a copy of
 * `process`, whose `PATH` a test may change and no command is then looked up in.
 */
const actual = (childProcess.ChildProcess.constructor as FunctionConstructor)('return process')() as NodeJS.Process;

/** Where a command is looked up when its environment has no `PATH`: by the system, then by a shell. Windows asks this process's. */
const SYSTEM_PATH = '/usr/bin:/bin:/usr/local/bin';

/** Write one call down for every open watch, where the command starts Node. */
function note(from: Starter, read: () => [string, readonly string[], Options]): void {
  let command: Command | undefined;
  try {
    const [file, args, { cwd, env = actual.env, shell }] = read();
    command = {
      file,
      args,
      shell: Boolean(shell),
      cwd: path.resolve(cwd instanceof URL ? url.fileURLToPath(cwd) : cwd ?? ''),
      path: env['PATH'] ?? env['Path'] ?? (process.platform === 'win32' ? actual.env['PATH'] : SYSTEM_PATH) ?? '',
      node: process.execPath,
    };
  } catch {
    // Read below as a command that may start Node.
  }
  for (const { programOf, starts, add } of host[OPEN]?.watches.values() ?? []) {
    let program: Program | undefined = null;
    try {
      if (command !== undefined) program = startedBy(command, programOf);
    } catch {
      // A command nothing could be read from is Node's to refuse. Until then it may be one that starts Node.
    }
    if (program === undefined) continue;
    const stack = stackUnder(from);
    const key = JSON.stringify([stack, program]);
    if (starts.has(key)) continue;
    starts.set(key, { stack, program });
    add?.({ stack, program });
  }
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
    note(watched, () => read(...given));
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

/** A line of what a watch writes: a start as it was seen, or the test files an answer is for. */
type Line = SeenStart | { readonly files: readonly string[] };

/** What one watch wrote, read back. */
interface Written {
  /** The test files answered for, each once for every answer. */
  readonly files: readonly string[];
  /** All the watch saw. `during` is the test file that answered next, or last: the one a start with no other caller is laid to. */
  readonly started: readonly (SeenStart & { readonly during: string })[];
}

/** Read what a watch wrote: nothing where its process was cut off in writing a line, which may be a start no answer holds. */
function read(written: string): Written {
  const files: string[] = [];
  const started: (SeenStart & { during: string })[] = [];
  let laid = 0;
  const lines = written.split('\n');
  if (lines.pop() !== '') return { files, started };
  for (const text of lines) {
    const line = JSON.parse(text) as Line;
    if ('files' in line) {
      files.push(...line.files);
      for (; laid < started.length; laid++) started[laid]!.during = line.files[0]!;
    } else {
      started.push({ ...line, during: files.at(-1) ?? '' });
    }
  }
  return { files, started };
}

/** Where a run's starts are written: beside its run directory, every file of which is read as a journal. */
function startedDirectory(runDirectory: string): string {
  return `${runDirectory}-started`;
}

/**
 * Answer for `testFiles` with all this watch sees, an empty list too: a file nobody
 * watched is the one with none. What is started after this is added as it happens,
 * until the run's next file is watched, or the run was read and its directory removed.
 */
function handOver(runDirectory: string, stamp: string, ...testFiles: readonly string[]): void {
  const watch = host[OPEN]?.watches.get(runDirectory);
  if (watch === undefined) return;
  const answer: Line = { files: testFiles };
  if (watch.add !== undefined) return watch.add(answer);
  const written = `${startedDirectory(runDirectory)}/${stamp}.jsonl`;
  mkdirSync(startedDirectory(runDirectory), { recursive: true });
  appendFileSync(written, linesOf(...watch.starts.values(), answer));
  watch.add = (line) => {
    if (existsSync(written)) appendFileSync(written, linesOf(line));
    else end(runDirectory);
  };
}

function linesOf(...lines: readonly Line[]): string {
  return lines.map((line) => `${JSON.stringify(line)}\n`).join('');
}

/** Whether this process watches for the run of `runDirectory`. */
function watches(runDirectory: string): boolean {
  return host[OPEN]?.watches.has(runDirectory) ?? false;
}

// Taken once: a test that replaces one of these must neither answer the watch nor count its calls.
const { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, statSync } = fs;

/** How much of a file is read to tell what runs it. */
const HEAD_BYTES = 2048;

/** The program `command` starts, as the rule the watch was given decides it, over the files it asks for. */
function startedBy(command: Command, programOf: ProgramOf): Program | undefined {
  const files = new Map<string, Kind | null>();
  for (;;) {
    const answer = programOf(command, files);
    if ('program' in answer) return answer.program;
    for (const file of answer.unread) files.set(file, kindOf(file));
    for (const file of answer.whole) files.set(file, { ...files.get(file)!, text: textOf(file) });
  }
}

/** What is at a path, or null where no file is, or none this process may see. */
function kindOf(file: string): Kind | null {
  let status: fs.Stats | undefined;
  try {
    // A command is looked for in every directory of `PATH`, and an error thrown for each miss is what that costs.
    status = statSync(file, { throwIfNoEntry: false });
  } catch {
    return null;
  }
  if (status?.isFile() !== true) return null;
  return { executable: process.platform === 'win32' || (status.mode & 0o111) !== 0, real: realpathSync(file), head: headOf(file) };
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

/** All of a script. One the shell can read no more than this process starts nothing. */
function textOf(file: string): string {
  try {
    return readFileSync(file, 'latin1');
  } catch {
    return '';
  }
}

export = { install, end, handOver, read, startedDirectory, watches };
