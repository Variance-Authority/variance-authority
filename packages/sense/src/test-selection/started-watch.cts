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
 * that was not handed it as an argument.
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
  readonly programOf: ProgramOf;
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
function install(watcher: Watcher, programOf: ProgramOf): void {
  end(watcher);
  const open = host[OPEN] ??= wrapStarts(programOf);
  open.watches.set(watcher, { starts: new Map() });
}

/** The last watch to end takes the wrappers off: Jest tears down the realm they were made in. */
function end(watcher: Watcher): void {
  const open = host[OPEN];
  open?.watches.delete(watcher);
  if (open?.watches.size === 0) open.close();
}

/** Whether `watcher` watches this process now. */
function watches(watcher: Watcher): boolean {
  return host[OPEN]?.watches.has(watcher) ?? false;
}

function wrapStarts(programOf: ProgramOf): Open {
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
    programOf,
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
    program = startedBy({
      file,
      args,
      shell: Boolean(shell),
      cwd: path.resolve(cwd instanceof URL ? url.fileURLToPath(cwd) : cwd ?? ''),
      path: env['PATH'] ?? env['Path'] ?? process.env['PATH'] ?? '',
      node: process.execPath,
    }, open.programOf);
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
 * What was started since the last answer; no answer where `watcher` does not watch.
 *
 * A process still running is answered again next time: a worker's next spec may
 * be the one that asks it something.
 */
function drain(watcher: Watcher): readonly SeenStart[] | undefined {
  const starts = host[OPEN]?.watches.get(watcher)?.starts;
  if (starts === undefined) return undefined;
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
const { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, realpathSync, statSync, writeFileSync } = fs;

/** How much of a file is read to tell what runs it. A script a shell may run is read whole. */
const HEAD_BYTES = 2048;

/** The program `command` starts, as the rule the watch was given decides it, over the files it asks for. */
function startedBy(command: Command, programOf: ProgramOf): Program | undefined {
  const files = new Map<string, Kind | null>();
  for (;;) {
    const answer = programOf(command, files);
    if ('program' in answer) return answer.program;
    for (const file of answer.unread) files.set(file, kindOf(file));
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
    const text = head.toString('latin1', 0, readSync(open, head, 0, HEAD_BYTES, 0));
    const byShell = text.startsWith('#!') ? /^#!.*sh\b/.test(text) : !text.includes('\0') && !/\.(?:[cm]?[jt]sx?|json)$/i.test(file);
    return byShell && text.length === HEAD_BYTES ? readFileSync(open, 'latin1') : text;
  } finally {
    closeSync(open);
  }
}

export = { install, end, watches, drain, handOver, startedDirectory };
