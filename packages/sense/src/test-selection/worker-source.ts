/**
 * Every module this seam generates, as text.
 *
 * Two modules are written rather than imported — the setup file each worker
 * evaluates, and the runner that opens a case scope — because each has to
 * arrive somewhere an import cannot reach it: a Vite virtual id, a worker with
 * no resolution root. They are gathered here so that what crosses that
 * boundary is one file to read, and so neither half that consumes them has to
 * carry the other's text.
 *
 * The collectors are not text. The setup module requires `collectors.cjs`,
 * which is the file Jest's setup runs, so the two runners share one
 * implementation rather than a copy each.
 */

import { vitestCutSource } from './case-cut.js';
import { assertionSlotSource } from './assertion-slot-source.js';
import { META_KEY } from './meta-key.js';
import { runnerHelpersSource } from './runner-helpers-source.js';
import { EXECUTION_GLOBAL } from './execution-global.js';
import { executionCollectorSource } from './probes.js';
import caseBreaks from './case-breaks.cjs';
import type { InstrumentMode } from '../instrument/index.js';

/**
 * This file, so the setup module can reach the collectors and the codec beside
 * it.
 *
 * The setup module is loaded by id through this plugin and has no directory of
 * its own to resolve a package name from, which leaves an absolute reference —
 * and it is taken with `createRequire` rather than an `import` because Vite
 * resolves every specifier a module it transforms names. A file under jsdom is
 * transformed in web mode, where an absolute `file:` URL is not a specifier
 * anything resolves, and the codec is CommonJS that has no business going
 * through a transform in either mode; so are the collectors. `node:module` is a builtin, so the one
 * import the setup module keeps is one every runner already externalizes.
 */
const HERE = import.meta.url;

/**
 * The module every test file evaluates before itself: the collector, and the
 * handoff at the end.
 *
 * What it entered goes out as a frame through the same codec the Jest half uses, so
 * neither runner's journals are a shape the other does not read, and neither
 * worker builds a row per module to hand one over.
 */
export interface SetupShim {
  /**
   * The specifier the runner's hooks are imported from. `vitest` when absent.
   *
   * `beforeAll`, `afterAll` and `expect` are the whole of what this module asks
   * a runner for, and Rstest spells all three the same way Vitest does — so the
   * one thing that differs between the two shims is the name above them.
   */
  readonly runner?: string;
  /**
   * Source that opens a case scope around each test, for a runner that cannot be
   * given a runner of its own. Evaluated after the collector is installed and
   * before the first hook is registered.
   */
  readonly scope?: string;
  /**
   * Follow each case's continuations through the async context, and name the
   * cases whose work outlived them.
   *
   * Off, the case running now is a variable, and a second case opening while one
   * is still open records the file whole. `collectors.cts` has both modes, and `cases.ts`
   * what each costs.
   */
  readonly continuations?: boolean;
  /** Where each case's story goes, when the run asked for stories. */
  readonly story?: string | undefined;
  /** The checkout the record names files against; given, the case scope keeps Eyes journals. */
  readonly root?: string;
  /** `false` keeps one bucket for the file and no case scope or frame: a run under `loads`. */
  readonly cases?: boolean;
}

export function setupSource(
  runDirectory: string,
  caseDirectory: string,
  shim: SetupShim = {},
): string {
  return `
import { afterAll, beforeAll, expect } from ${JSON.stringify(shim.runner ?? 'vitest')};
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
const senseRequire = createRequire(${JSON.stringify(HERE)});
const journalFormat = senseRequire('./journal-format.cjs');
const collector = ${shim.cases === false ? `senseRequire('./collectors.cjs').flat(globalThis)` : `senseRequire('./collectors.cjs').scoped(
  globalThis, ${shim.continuations === true}, ${shim.story === undefined
    ? 'undefined'
    : `senseRequire('../story/format.cjs').storyWriter(${JSON.stringify(shim.story)}, undefined, senseRequire('./story-run.cjs').storyRunOf(${JSON.stringify(runDirectory)}))`}, ${shim.root === undefined ? 'undefined' : JSON.stringify(shim.root)})`};
const watch = senseRequire('./started-watch.cjs');
watch.install(${JSON.stringify(runDirectory)}, senseRequire('./started-command.cjs').programOf, ${shim.root === undefined ? 'undefined' : JSON.stringify(shim.root)});
const seal = (testFile) => collector.seal(testFile);
const finish = (testFile) => collector.finish(testFile);
const runaways = () => collector.runaways();
${shim.cases === false ? '' : shim.scope ?? ''}
// What had run before the file's first test. The file is collected — its
// imports evaluated, its top level run — before any hook runs, so a function
// counted here ran as a consequence of loading, not of a test. Read off the
// ambient bucket, which is the only one that exists at this point: no case has
// opened a scope yet. It is closed as a record of its own rather than copied.
const testPath = () => {
  const testFile = expect.getState().testPath;
  if (!testFile) throw new Error('variance-authority could not identify the current Vitest file');
  return testFile;
};
let loaded = new Map();
beforeAll(() => { loaded = seal(testPath()); });
afterAll(async () => {
  const testFile = testPath();
  const stamp = process.pid + '-' + randomUUID();
  const { modules, frames } = finish(testFile);
  await mkdir(${JSON.stringify(runDirectory)}, { recursive: true });
  await writeFile(
    ${JSON.stringify(`${runDirectory}/`)} + stamp + '.va',
    journalFormat.encodeJournal(testFile, modules, loaded),
  );
  watch.handOver(${JSON.stringify(runDirectory)}, stamp, testFile);
  const outlived = runaways();
  if (outlived.length > 0) {
    console.warn(
      'variance-authority: async work still running after its case finished in ' + testFile +
      ' (recorded against the case that started it):\\n  ' + outlived.join('\\n  '),
    );
  }
${caseWriterSource(caseDirectory)}});`;
}

/** What a page that tapes adds to the setup module: the tape's script, and the runner's hooks that hand each case's tape over. */
export interface PageStorySource {
  readonly tape: string;
  readonly hooks: string;
}

/**
 * The setup module for a test file that runs in a page: the page collector, and
 * the handoff through the runner at the end.
 *
 * A page has no disk and no builtins, so the frame {@link setupSource} writes
 * has nowhere to go. What does reach the Vitest process is the file task
 * itself: the runner sends its `meta` with the file's result once `afterAll`
 * has run, which is the one channel the page and the reporter already share.
 * The two drains are what {@link setupSource} reads as `loaded` and `modules`:
 * everything before the first test, then everything after it.
 *
 * The collector is the one a built preview carries, evaluated in a block where
 * a bundle's module scope would put it; a realm that already has one keeps it.
 * With `story`, the page tapes too: its `tape` goes in before the collector
 * and its `hooks`, the runner's, hand each case's tape over.
 */
export function browserSetupSource(mode?: InstrumentMode, runner = 'vitest', story?: PageStorySource): string {
  // FIXME: Vitest is the default runner of a runner-neutral file; the caller names it (No runner is the default).
  return `
import { afterAll, beforeAll${story === undefined ? '' : ', afterEach, beforeEach'} } from ${JSON.stringify(runner)};
${story?.tape ?? ''}
{${executionCollectorSource(mode)}}
const execution = globalThis[${JSON.stringify(EXECUTION_GLOBAL)}];
let loaded = [];
// FIXME: what the page read (each drain's \`read\`) is laid on no case, where
// spec 0102 lays a Vitest or Rstest browser read on the case running it.
beforeAll(() => { loaded = execution.drain().modules; });${story?.hooks ?? ''}
// Vitest hands the hook the file task, first through Vitest 4 and second from
// 5, where the first is a fixture context and a parameter the hook names has
// to destructure it. So the hook names none. Rstest hands it the file's
// context, whose \`meta\` it reports with the file's result.
afterAll(function () {
  const file = [...arguments].find((task) =>
    typeof task?.filepath === 'string' && (task.type === 'suite' || typeof task.meta === 'object'));
  if (file === undefined) return;
  (file.meta ??= {})[${JSON.stringify(META_KEY)}] = { loaded, ran: execution.drain().modules };
});
`;
}

/**
 * The tail of the setup module's `afterAll`: every bucket out as its own frame.
 *
 * One file per test file rather than per case, because a case per file is a file
 * per case per worker — hundreds of thousands of them on the suite this is sized
 * for. The ambient bucket writes itself under the bare file path, which is what
 * {@link unpackCase} reads back as *the bucket no case owns*.
 */
export function caseWriterSource(caseDirectory: string): string {
  return `
  if (frames !== undefined && frames.length > 0) {
    await mkdir(${JSON.stringify(caseDirectory)}, { recursive: true });
    await writeFile(${JSON.stringify(caseDirectory + '/')} + stamp + '.vac', journalFormat.packFrames(frames));
  }
`;
}

/**
 * The runner half, as source, because Vitest loads a runner by module id.
 *
 * `runTask` is the one seam in `@vitest/runner` that *wraps* the test function
 * rather than being called beside it, which is the whole requirement: an
 * `AsyncLocalStorage` needs an enclosing call, and `onBeforeRunTask` and
 * `afterEach` are neighbours, not enclosures. Everything the case awaits resolves
 * inside the store, and two concurrent cases each stay in their own — which is
 * the property a hook-based drain cannot have at any price.
 *
 * `beforeEach` runs outside this, deliberately: it is called by `runTest` before
 * `runTask`, so nothing can wrap it from here. Its crossings land in the ambient
 * bucket and reach every case in the file.
 *
 * The module also installs the realm's probe root, because it is the first
 * module of the configuration's a worker evaluates. Vitest imports the runner,
 * then the `snapshotSerializers` and `diff` files, and only then a test file's
 * `setupFiles` — the same order on 2, 3 and 4. A serializer that imports product
 * source runs its probes before the setup module exists, and with no root there
 * the first of them is a `TypeError` that fails every file. Installed here,
 * those probes write into a bucket the setup module's collector takes as its
 * file's ambient one, so the file is recorded as having loaded what its worker
 * evaluated for it, as it is for a setup file's imports; a case that prints
 * through the serializer is credited with what it called.
 *
 * @param runner How this module should spell `@vitest/runner`, and its `utils`
 * entry, on the Vitest lines that ship it: 2, 3 and 4. The runner is a file in
 * the project root, and `@vitest/runner` is a dependency of Vitest rather than
 * of the project — under a node_modules layout that does not hoist, a bare
 * specifier there resolves to nothing and every test file fails to load. The
 * caller resolves it; see `runnerImports` in [`vitest.ts`](./vitest.ts). Absent,
 * the module imports nothing but `vitest`, as Vitest 5 needs: it ships neither
 * `@vitest/runner` nor `vitest/runners`, and its `TestRunner` hands out the
 * test's function and a suite's hooks itself. `recording` is the engine the setup module's
 * collector will ask for, which a realm decides once: the same `continuations`
 * and story answers the caller hands {@link setupSource}.
 */
export function caseRunnerSource(
  runner: {
    readonly module?: string;
    readonly utils?: string;
    readonly finished?: string;
    readonly cut?: string;
    readonly recording?: { readonly continuations: boolean; readonly story: boolean };
  } = {},
): string {
  const recording = runner.recording === undefined
    ? ''
    : `createRequire(${JSON.stringify(HERE)})('./collector-realm.cjs').preload(globalThis, ${
      runner.recording.continuations
    }, ${runner.recording.story});\n`;
  return `
import * as vitest from 'vitest';
${runnerHelpersSource(runner.module, runner.utils)}
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

${recording}
// The runner's own tree, cut to what the fold reads a file's outcome from. The
// reporter is handed the same tree, and a command-line \`--reporter\` replaces
// the reporter: an editor that runs one test from the gutter passes its own.
// The mode is in the cut because a test the runner never started, a todo or a
// skip, has no result on Vitest 2, and its mode is the only outcome it has.
// Beside it, whether this runner wrote skips of its own: a name filter, in the
// configuration the worker collected under, and a cancel, which rewrites the
// tests it had not reached in this worker's copy of the tree and no other.
// Every result also keeps the duration the runner measured, and every task its
// name and id, which is what joins a case's duration to the case the scope
// recorded under the same id; nothing here reads a clock.
const finished = ${JSON.stringify(runner.finished ?? null)};
const tree = (task) => ({
  ...(task.name === undefined ? {} : { name: task.name }),
  ...(task.id === undefined ? {} : { id: task.id }),
  ...(task.mode === undefined ? {} : { mode: task.mode }),
  ...(task.result === undefined ? {} : {
    result: {
      state: task.result.state,
      ...(typeof task.result.duration === 'number' ? { duration: task.result.duration } : {}),
    },
  }),
  ...(task.tasks === undefined ? {} : { tasks: task.tasks.map(tree) }),
});

// A file's phases, under the record's names, as the runner measured them; the
// reader keeps the ones that are durations. Its cases are the file's own result.
const phases = (file) => ({
  prepare: file.prepareDuration,
  environment: file.environmentLoad,
  setup: file.setupDuration,
  collect: file.collectDuration,
  cases: file.result?.duration,
});

const caseScope = () => globalThis[Symbol.for('variance-authority.test-selection.cases')];
// The breaks \`variance proves\` names for this run, when it names any: required
// before any test file loads, so a break a file reaches as it loads is heard.
const breaks = globalThis.process?.env?.[${JSON.stringify(caseBreaks.PLAN_VARIABLE)}]
  ? createRequire(${JSON.stringify(HERE)})('./vitest-case-breaks.cjs').caseBreaks()
  : undefined;
// The declaration path under the file, which is what a reader recognises a
// case by. The runner's own \`test.id\` is unique and is carried beside it,
// because it is positional and moves when a case is inserted above. The
// project that runs the file rides with it: two projects' copies of one case
// are two cases.
let caseOwner;
const caseKey = (test) => {
  const file = test.file?.filepath ?? test.file?.name ?? '';
  // Required here, where a case is recorded, and not at the top: a runner that
  // records nothing never loads it.
  caseOwner ??= createRequire(${JSON.stringify(HERE)})('./case-owner.cjs');
  return caseOwner.packCase(file, testName(test), test.id, test.file?.projectName, test.timeout);
};

// Where a \`variancePrecondition\` call stands. Hooks are wrapped when their
// suite starts, each knowing its depth and, for a \`beforeEach\`, the case it
// runs for. A \`beforeAll\` or an \`afterAll\` runs for no one case, and a call
// in one throws, as a call while the file collects does.
const WRAPPED = Symbol('variance-authority.wrapped-hook');
// Each try's count is filled again once its failure callbacks ran, which Vitest runs after its \`onFinished\` ones.
const counted = new WeakMap();
${assertionSlotSource()}
const hookAt = (kind, depth, args) => {
  if (kind === 'afterEach') return { kind: 'after' };
  if (kind !== 'beforeEach') {
    return { kind: 'outside', because: 'ran in ' + (kind === 'beforeAll' ? 'a beforeAll' : 'an afterAll') + ', which runs for no one case' };
  }
  const test = args[0]?.task;
  return test === undefined
    ? { kind: 'outside', because: 'ran in a beforeEach Vitest named no case for' }
    : { kind: 'each', depth, case: caseKey(test) };
};

${vitestCutSource(runner.cut)}
export default class extends VitestTestRunner {
  // Before the file's tests are wrapped in the runner's limit, so a stopped attempt's limit is cleared rather than waited out.
  async onCollectStart(file) {
    breaks?.collecting();
    await super.onCollectStart?.(file);
  }

  async onCollected(files) {
    await super.onCollected?.(files);
    const skipped = [];
    for (const file of files) {
      const names = cutOf(file.filepath);
      if (names !== undefined) skipCut(file, new Set(names), skipped);
    }
    // A test the breaks plan nothing for here is skipped as a cut skips it: another run tries it, or no break needs it.
    for (const { file, unplanned } of breaks?.collected(files, testName) ?? []) skipCut(file, unplanned, skipped);
    if (skipped.length > 0) await this.onTaskUpdate?.(skipped, []);
  }

  async onBeforeRunSuite(suite) {
    await super.onBeforeRunSuite?.(suite);
    const scope = caseScope();
    const hooks = scope?.within === undefined ? undefined : getHooks(suite);
    if (hooks === undefined) return;
    const depth = depthOf(suite);
    for (const kind of ['beforeAll', 'beforeEach', 'afterEach', 'afterAll']) {
      const registered = hooks[kind] ?? [];
      const kept = [];
      for (const hook of registered) {
        if (hook[WRAPPED] === true) {
          kept.push(hook);
          continue;
        }
        kept.push(Object.assign(function (...args) {
          return scope.within(hookAt(kind, depth, args), () => hook.apply(this, args));
        }, { [WRAPPED]: true }));
      }
      registered.splice(0, registered.length, ...kept);
    }
  }

  async onAfterRunFiles(files) {
    await super.onAfterRunFiles?.(files);
    if (finished === null) return;
    await mkdir(finished, { recursive: true });
    const runnerSkipped = Boolean(this.config?.testNamePattern) || this.cancelRun === true;
    await writeFile(
      finished + '/' + process.pid + '-' + randomUUID() + '.json',
      JSON.stringify(files.map((file) => ({ filepath: file.filepath, runnerSkipped, project: file.projectName ?? '', phases: phases(file), ...tree(file) }))),
    );
  }

  // An attempt is its hooks as well as its body, and Eyes hands a journal over
  // in \`afterEach\`: the scope attends the case from here until the test's
  // \`onFinished\` callbacks, which run once its \`afterEach\` hooks are done.
  //
  // Each try also leaves how many assertions it ran: the shared expect, which
  // starts again at every try, and what the try added to the context's own,
  // which counts on across them. A concurrent case shares the shared one with
  // its neighbours, and its own misses what a helper asserts on the shared
  // one, so neither is its count and its slot stays empty.
  async onBeforeTryTask(test, options) {
    await super.onBeforeTryTask?.(test, options);
    breaks?.begin(test, options);
    const fill = openAssertionSlot(test.meta ??= {});
    const own = () => (test.context?._local === true ? test.context.expect.getState().assertionCalls : 0);
    const base = own();
    const count = () => {
      if (test.concurrent) return;
      const calls = globalThis[Symbol.for('expect-global')]?.getState?.().assertionCalls;
      const added = own();
      if (typeof calls === 'number' && typeof added === 'number') fill(calls + added - base);
    };
    (test.onFinished ??= []).push(count);
    counted.set(test, count);
    const scope = globalThis[Symbol.for('variance-authority.test-selection.cases')];
    if (typeof scope?.begin !== 'function') return;
    scope.begin();
    (test.onFinished ??= []).push(() => scope.leave());
  }

  // Before the runner reads how the attempt ended: a break's failure is the
  // break's, and the case runs its next attempt as it ran its first. The
  // try's count is filled again after, once its failure callbacks ran.
  async onAfterRetryTask(test, options) {
    breaks?.end(test, options);
    await super.onAfterRetryTask?.(test, options);
    counted.get(test)?.();
    counted.delete(test);
  }

  // After every attempt of the case and the hooks around each, whose teardown
  // runs after \`onAfterRetryTask\`: a failure there is the closing attempt's.
  async onAfterRunTask(test) {
    breaks?.finished(test);
    await super.onAfterRunTask?.(test);
  }

  runTask(test) {
    if (breaks?.vacant() === true) return undefined;
    const fn = getFn(test);
    if (!fn) throw new Error('variance-authority: Vitest gave a task with no function');
    const scope = globalThis[Symbol.for('variance-authority.test-selection.cases')];
    const run = scope === undefined ? fn : () => scope.enter(caseKey(test), fn);
    return breaks === undefined ? run() : breaks.within(test, run);
  }
}
`;
}
