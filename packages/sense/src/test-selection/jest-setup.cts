/**
 * The half of the Jest seam that writes a test file's journal.
 *
 * Named in `setupFilesAfterEnv` by `withTestSelection`, so Jest evaluates it in
 * every test file's context before the file itself. `afterAll` and `expect`
 * come from `@jest/globals`, which the runtime answers inside the sandbox
 * whether or not the project injects globals. CommonJS on purpose: a file
 * under `node_modules` is not transformed, so an ES `import` here would be a
 * syntax error in every project that did not opt into ES modules.
 *
 * What it reads is the collector `jest-globals.cts` installs: a log of the
 * regions the file entered, each logged the first time and never again. It goes
 * to the run directory the reporter named as a frame, from `afterAll`,
 * synchronously, and what the suite is charged for here is one sort of that log
 * — the regions the file entered, not the regions it loaded. The journal never
 * crosses the worker's IPC channel and never accumulates — a run of twenty
 * thousand files is twenty thousand small files on disk, not one map in the
 * parent's heap.
 *
 * Where the run asked for per-case crossings this file is also where a case
 * scope is opened. Jest exposes no seam that *wraps* a test the way Vitest's
 * `runTask` does, so the enclosure is taken rather than asked for: jest-circus
 * hands every case to its event handlers before it calls the body, and the case
 * it hands over is a mutable object whose `fn` is that body. Replacing the `fn`
 * there is the enclosure an {@link AsyncLocalStorage} needs, and it is the one
 * thing `beforeEach` and `afterEach` can never be.
 *
 * It is also inversion of control, which is why it reaches placements a search
 * of the realm cannot. The runner announces the case; nothing here has to find
 * the declarer that registered it. A file that imported `it` from
 * `@jest/globals` — what `injectGlobals: false` forces, and what any file may
 * do anyway — is bracketed by the same handler as a file using the injected
 * one, because both arrive as the same object in the same event.
 */

import globals = require('@jest/globals');
import fs = require('node:fs');
import crypto = require('node:crypto');
import install = require('./jest-globals.cjs');
import journalNames = require('./jest-journal-name.cjs');
import concurrentCases = require('./jest-concurrent.cjs');
import startedWatch = require('./started-watch.cjs');
import thrown = require('./jest-thrown.cjs');
import standalone = require('./jest-standalone-ends.cjs');
import caseOwner = require('./case-owner.cjs');
import journals = require('./journal-format.cjs');
import registry = require('./jest-registry.cjs');
import type { ModuleId } from '../instrument/index.js';

const { afterAll, beforeAll, beforeEach, expect } = globals;

// Installed by `setupFiles` already in a configuration `withTestSelection`
// wrote; installed here for one that named this file alone.
const collector = install();

// The project this sandbox runs the file for, from the `globals` that
// `withTestSelection` gave it (`PROJECT_GLOBAL` in `jest.ts`): the same file
// under two projects is the same path, and only this tells its cases, and its
// journal, apart from the other project's.
const named = (globalThis as Record<string, unknown>)['variance-authority.project'];
const project = typeof named === 'string' ? named : undefined;

// What had run before the file's first test: Jest evaluates the file to
// collect its tests, then runs the hooks, so every module the file imports has
// been evaluated by now and whatever its top level called has been counted.
// The ambient bucket is the only one that exists at this point, and where cases
// are recorded it is closed here as a record of its own rather than copied.
let loaded: ReadonlyMap<ModuleId, Uint32Array> = new Map();
beforeAll(() => {
  const testFile = expect.getState().testPath;
  if (testFile === undefined) throw new Error('variance-authority could not identify the current Jest file');
  install.environmentInputs();
  loaded = collector.seal(testFile);
});

/**
 * Fail the file where Jest's registry holds a module whose probes registered
 * and that the journal never entered, before the journal is written: see
 * `jest-registry.cts`. `require` here is Jest's, and its `cache` the file's registry.
 */
function heldAgainstRegistry(testFile: string, modules: ReadonlyMap<ModuleId, Uint32Array>): void {
  const root = process.env['VARIANCE_AUTHORITY_TEST_SELECTION_ROOT'];
  if (root === undefined) {
    throw new Error('variance-authority has no checkout root: the reporter withTestSelection adds must be configured too');
  }
  const missing = registry.unentered(root, Object.keys(require.cache), collector.registered(), [...modules.keys(), ...loaded.keys()]);
  if (missing.length === 0) return;
  throw new Error(
    `variance-authority recorded none of these modules for ${testFile}, though Jest evaluated them and their probes ` +
      `registered:\n  ${missing.join('\n  ')}\nThe journal would select too little, so it is not written. ` +
      'This is a defect in variance-authority: report it with this message.',
  );
}

const collected = markCollected();
if (collector.scoped) openCaseScopes();
skipTheCut();
repeatUnderBreaks();

afterAll(() => {
  const runDirectory = process.env['VARIANCE_AUTHORITY_TEST_SELECTION_RUN'];
  if (runDirectory === undefined) {
    throw new Error(
      'variance-authority has no run directory: the reporter withTestSelection adds must be configured too',
    );
  }
  const testFile = expect.getState().testPath;
  if (testFile === undefined) throw new Error('variance-authority could not identify the current Jest file');

  const stamp = `${process.pid}-${crypto.randomUUID()}`;
  install.environmentInputs();
  const { modules, frames } = collector.finish(testFile);
  heldAgainstRegistry(testFile, modules);
  fs.mkdirSync(runDirectory, { recursive: true });
  fs.writeFileSync(`${runDirectory}/${journalNames.journalName(stamp, project)}`, journals.encodeJournal(testFile, modules, loaded, collected.at));
  concurrentCases.writeConcurrent(runDirectory, stamp, testFile, concurrent);
  startedWatch.handOver(runDirectory, stamp, process.env['VARIANCE_AUTHORITY_TEST_SELECTION_ROOT'] ?? process.cwd(), testFile);

  const outlived = collector.runaways();
  if (outlived.length > 0) {
    console.warn(
      `variance-authority: async work still running after its case finished in ${testFile} ` +
        `(recorded against the case that started it):\n  ${outlived.join('\n  ')}`,
    );
  }

  const caseDirectory = process.env['VARIANCE_AUTHORITY_TEST_SELECTION_CASES'];
  // One file per test file rather than per case: a case per file is a file per
  // case per worker — hundreds of thousands of them on the suite this is sized
  // for. The ambient buckets write themselves under the bare file path, which
  // is what `unpackCase` reads back as *the bucket no case owns*.
  if (frames === undefined || caseDirectory === undefined || frames.length === 0) return;
  fs.mkdirSync(caseDirectory, { recursive: true });
  fs.writeFileSync(`${caseDirectory}/${stamp}.vac`, journals.packFrames(frames));
});

/**
 * Open a scope of its own around every case, by both routes at once.
 *
 * The runner's own event is the one that reaches everything, and the declarer
 * wrapping stays behind it for a host that is not jest-circus. They compose
 * because each refuses a body the other already enclosed: a declared body is
 * marked as it is wrapped, and the handler leaves a marked one alone. Running
 * both is not redundancy for its own sake — the handler is the only route to a
 * case whose registrar was imported, and the declarers are the only route left
 * if the event never arrives.
 */
function openCaseScopes(): void {
  let ordinal = 0;
  const nextId = (): string => String(ordinal++);

  // The first `beforeEach` of every case, registered before the file's own:
  // what a `beforeEach` said for a case that never ran — it threw after
  // speaking — is forgotten before the next case's hooks speak. An attempt
  // begins once: where `test_start` already opened it, this says nothing.
  beforeEach(() => {
    if (!attempting) attempt('begin');
  });

  bracketEveryCase(nextId);

  const realm = globalThis as Record<string, unknown>;
  for (const name of ['test', 'it', 'fit', 'xit', 'xtest']) {
    const base = realm[name];
    if (typeof base === 'function') realm[name] = enclosing(base as Declarer, nextId);
  }
}

/** A case whose body is already enclosed, so the second route leaves it alone. */
const bracketed = new WeakSet<CaseBody>();

/** The full name of the case each enclosed body runs for, as `test_fn_start` hands the case over: see `scopeCase`. */
const runnerNames = new WeakMap<CaseBody, string>();

/** A describe block as jest-circus holds it: its name and the block it nests in. */
interface CircusBlock {
  readonly name: string;
  readonly parent?: CircusBlock | undefined;
}

/** A block of jest-circus's tree as `run_start` hands it, before any case runs. */
interface CircusNode {
  readonly type: string;
  readonly name: string;
  mode?: string | undefined;
  readonly parent?: CircusBlock | undefined;
  readonly children?: readonly CircusNode[];
}

/**
 * Mark skipped the cases the selection cut from this file, as `it.skip` would
 * have, before the first of them runs.
 *
 * The filter wrote the cut in the process that read the selection, and named
 * the file in the environment every worker forks with; see `case-cut.ts`. A
 * case is named here as the record names it, `currentTestName`: its describes
 * and its own name, by spaces. One the file skips already, or leaves out under
 * `only`, keeps the mode it has. The tree is the one the handler is handed:
 * `getState` from the sandbox's `jest-circus` reads a state of its own.
 */
function skipTheCut(): void {
  const cutFile = process.env['VARIANCE_AUTHORITY_TEST_SELECTION_CUT'];
  if (cutFile === undefined) return;
  const register = circusHandlers<{ rootDescribeBlock?: CircusNode }>();
  if (register === undefined) return;
  register(
    (event, state): void => {
      if (event.name !== 'run_start' || state.rootDescribeBlock === undefined) return;
      const testFile = expect.getState().testPath;
      const names = testFile === undefined ? undefined : cutIn(cutFile)[testFile];
      if (names === undefined) return;
      const cut = new Set(names);
      const walk = (block: CircusNode): void => {
        for (const child of block.children ?? []) {
          if (child.type !== 'test') walk(child);
          else if (child.mode === undefined && cut.has(fullName(child))) child.mode = 'skip';
        }
      };
      walk(state.rootDescribeBlock);
    },
  );
}

/** Keep the error name first. The same runner events give a standalone break its terminal failures and a shared run its repeated attempts. */
function repeatUnderBreaks(): void {
  const register = circusHandlers<object>();
  if (register === undefined) return;
  const thrownBy = thrown.keepThrown(register);
  standalone.keepStandaloneFailures(register, () => expect.getState().testPath, fullName, thrownBy);
  if (!process.env['VARIANCE_AUTHORITY_BREAKS']) return;
  const { repeatCases } = require('./jest-case-breaks.cjs') as typeof import('./jest-case-breaks.cjs');
  repeatCases(register, fullName, () => expect.getState().testPath, thrownBy);
}

/**
 * When collecting ended: jest-circus's `run_start`, after the file's tests are
 * declared and before any hook runs, the project's own setup files' included.
 * The reporter splits the file's time into its collect and its cases there.
 * Read from the clock Jest's own `perfStats` stamps read: the `Date.now` Jest
 * keeps under `jest-native-now` before anything can fake it, taken here, as
 * jest-circus takes it, before the project's setup files run. Unmarked where
 * the runner is not jest-circus.
 */
function markCollected(): { at?: number } {
  const mark: { at?: number } = {};
  const native = (globalThis as { [key: symbol]: unknown })[Symbol.for('jest-native-now')];
  const now = typeof native === 'function' ? (native as () => number) : Date.now.bind(Date);
  circusHandlers()?.((event): void => {
    if (event.name !== 'run_start') return;
    mark.at = now();
  });
  return mark;
}

/**
 * The cut at `file`, or none when it is gone: a Jest a test starts inherits the
 * variable, and the run that wrote the cut removes it when that run completes.
 */
function cutIn(file: string): Record<string, readonly string[]> {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, readonly string[]>;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
}

/** What jest-circus hands a handler: the case, with the body about to be called. */
interface CircusEvent {
  readonly name: string;
  readonly test?: { fn?: unknown; name?: unknown; timeout?: number; concurrent?: boolean; parent?: CircusBlock } | undefined;
  readonly hook?: { readonly type: string; readonly parent: CircusBlock } | undefined;
}

/**
 * jest-circus's way to add a handler, or undefined under another runner. It is
 * resolved at run time, from the sandbox: jest-circus is the runner Jest has
 * defaulted to since 27, but it is the project's to replace, and a project that
 * replaced it must still get everything else in this file.
 */
function circusHandlers<State>(): ((handler: (event: CircusEvent, state: State) => void) => void) | undefined {
  let circus: { addEventHandler?: unknown };
  try {
    circus = require('jest-circus') as { addEventHandler?: unknown };
  } catch {
    return undefined;
  }
  const register = circus.addEventHandler;
  return typeof register === 'function' ? (register as (handler: (event: CircusEvent, state: State) => void) => void) : undefined;
}

/**
 * Take the enclosure from the runner rather than from the realm, and bracket each
 * attempt for Eyes in the same handler. The caller does not rely on this alone:
 * the declarer wrapping it installs next covers the injected globals whether the
 * event arrives or not.
 */
function bracketEveryCase(nextId: () => string): void {
  const register = circusHandlers<{ testTimeout?: number }>();
  if (register === undefined) return;

  register((event, state): void => {
    placeCalls(event);
    // Opened before the attempt's `beforeEach` and closed after its `afterEach`, so a
    // journal handed over in teardown still finds its case; a skipped or todo case ends at its own event.
    if (event.name === 'test_start') {
      attempting = true;
      attempt('begin');
    }
    if (event.name === 'test_done' || event.name === 'test_skip' || event.name === 'test_todo') {
      attempting = false;
      attempt('leave');
    }
    // Jest counts a case declared concurrent on the one `expect` the cases beside it share, so the reporter is told to leave its count unread.
    if (event.name === 'test_done' && event.test?.concurrent === true) concurrent.add(fullName(event.test));
    // Dispatched immediately before jest-circus reads `test.fn`, so the body set here is the body
    // that runs; a case the runner skips never reaches it. A retry re-runs the same case object,
    // whose `fn` is already enclosed, and the attempt takes a fresh ordinal.
    if (event.name !== 'test_fn_start') return;
    const held = event.test;
    if (held === undefined) return;
    // As jest-circus resolves it, for which a timeout of 0 is no timeout given.
    heldTo = held.timeout || state.testTimeout;
    const body = held.fn;
    if (typeof body !== 'function') return;
    if (!bracketed.has(body as CaseBody)) held.fn = scopeCase(body as CaseBody, held.name, nextId);
    runnerNames.set(held.fn as CaseBody, fullName(held));
  });
}

/** The full names of this file's cases declared `concurrent` that ended: see `jest-concurrent.cts`. */
const concurrent = new Set<string>();

/** A case's name as Jest reports it, built as jest-circus builds it: its describes' names and its own, the root's left out. */
function fullName(test: { readonly name?: unknown; readonly parent?: CircusBlock | undefined }): string {
  const names = [String(test.name)];
  for (let block = test.parent; block?.parent !== undefined; block = block.parent) names.unshift(block.name);
  return names.join(' ');
}

/** Whether the runner's own event opened an attempt that it has not closed yet. */
let attempting = false;

/** Open or close the attending bracket, where the realm's case scope keeps one. */
function attempt(edge: 'begin' | 'leave'): void {
  const scope = (globalThis as { [key: symbol]: Partial<Record<'begin' | 'leave', () => void>> | undefined })[
    Symbol.for('variance-authority.test-selection.cases')
  ];
  scope?.[edge]?.();
}

/**
 * Tell the recorder where a `variancePrecondition` call stands, from the hooks
 * jest-circus announces, from a hook's start to its end. A `beforeEach` names
 * no case, because the case's key is minted when its body is entered, which is
 * right after; Jest runs one case's hooks at a time. A `beforeAll` and an
 * `afterAll` run for no one case, and a call in one throws, as a call while the
 * file is collected does.
 */
function placeCalls(event: CircusEvent): void {
  const scope = (globalThis as { [key: symbol]: { phase?: (where: unknown) => void } | undefined })[
    Symbol.for('variance-authority.test-selection.cases')
  ];
  if (scope?.phase === undefined) return;
  switch (event.name) {
    case 'hook_start': {
      const { type, parent } = event.hook!;
      scope.phase(
        type === 'beforeEach'
          ? { kind: 'each', depth: depthOf(parent) }
          : type === 'afterEach'
          ? { kind: 'after' }
          : { kind: 'outside', because: `ran in ${type === 'beforeAll' ? 'a beforeAll' : 'an afterAll'}, which runs for no one case` },
      );
      return;
    }
    case 'hook_success':
    case 'hook_failure':
      scope.phase(undefined);
  }
}

/** How many describes deep a block is; the file's own block is none. */
function depthOf(block: CircusBlock | undefined): number {
  let depth = 0;
  for (let at = block; at?.parent !== undefined; at = at.parent) depth += 1;
  return depth;
}

type Declarer = ((...args: unknown[]) => unknown) & Record<string, unknown>;

/** The same declarer, handing the runner a body that opens its case's scope. */
function enclosing(base: Declarer, nextId: () => string): Declarer {
  const wrapped = ((...args: unknown[]): unknown => {
    const [declared, body, ...rest] = args;
    if (typeof body !== 'function') return base(...args);
    return base(declared, scopeCase(body as CaseBody, declared, nextId), ...rest);
  }) as Declarer;

  for (const key of Object.keys(base)) {
    const member = base[key];
    if (typeof member !== 'function') continue;
    // `each` answers with the declarer rather than being one, so it is the
    // result that has to be wrapped and not the call. Everything else —
    // `only`, `skip`, `concurrent`, `failing`, `todo` — declares directly.
    wrapped[key] = key === 'each'
      ? (...args: unknown[]): unknown =>
        enclosing((member as Declarer).apply(base, args) as Declarer, nextId)
      : enclosing(member as Declarer, nextId);
  }
  return wrapped;
}

type CaseBody = (this: unknown, ...args: unknown[]) => unknown;

// `test.each` registers a generated case body around the body it was handed.
// The circus route encloses that generated body and the declarer route has
// already enclosed the body inside it, so executing one case enters both
// wrappers synchronously. The outer, runner-named enclosure owns the case; a
// wrapper reached inside it is the same case, not concurrency.
let enclosingCase = 0;

// What the case about to run is held to. The declarer route encloses a body before
// any limit is known, so it is read when the body runs; interleaved cases are not supported.
let heldTo: number | undefined;

/**
 * One case's body, run inside the scope its crossings belong to, under the name
 * the runner resolved — its describes, its own, and what a table substituted —
 * since that is how a reader recognises a case. The id beside it only tells two
 * cases of one name apart, and is kept for the case's retries.
 */
function scopeCase(body: CaseBody, declared: unknown, nextId: () => string): CaseBody {
  let id: string | undefined;
  const run = function (this: unknown, ...args: unknown[]): unknown {
    const scope = (globalThis as { [key: symbol]: { enter: <R>(key: string, body: () => R) => R } | undefined })[
      Symbol.for('variance-authority.test-selection.cases')
    ];
    if (scope === undefined) return body.apply(this, args);
    if (enclosingCase > 0) return body.apply(this, args);
    id ??= nextId();
    const { currentTestName: running, testPath } = expect.getState();
    // The case `test_fn_start` handed over, since `currentTestName` names another case once a
    // concurrent body starts beside it; where no event handed one over, the running or declared name.
    const name = runnerNames.get(run) ?? (typeof declared === 'string' && typeof running === 'string' && running.endsWith(declared)
      ? running
      : String(declared));
    enclosingCase += 1;
    try {
      return scope.enter(caseOwner.packCase(testPath ?? '', name, id, project, heldTo), () => body.apply(this, args));
    } finally {
      enclosingCase -= 1;
    }
  };
  // Jest reads the arity: a body declared with `done` and handed over with none is never called back.
  Object.defineProperty(run, 'length', { value: body.length, configurable: true });
  bracketed.add(run);
  return run;
}
