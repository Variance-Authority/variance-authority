/**
 * One recording, shared by every half of a seam that takes part in it.
 *
 * The two halves of a runner seam never land in the same module. A Vitest run
 * with `projects` is several configuration files, each evaluated on its own:
 * transforms belong to a project, while reporters are a root-only option. An
 * Rstest run puts its transform in an Rspack loader, which the bundler loads by
 * path and not through the configuration that named it. Either way the halves
 * have to find each other, and a module-level variable cannot do it.
 *
 * Keyed by the snapshot being written, on the realm, because that is exactly the
 * scope a run has: one runner process, one coverage file, however many
 * configuration modules and loader instances were evaluated to describe it.
 */

import { mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import type { InstrumentMode, ModuleId } from '../instrument/index.js';
import { probesRegions } from '../instrument/identity.js';
import { askedForStories } from '../story/directory.js';
import { defaultInclude, type CapturedModule, type ProbePlacement } from './instrumented-modules.js';
import type { RunCoverage } from './format.js';
import type { RunnerProjects } from './left-out.js';
import storyRuns from './story-run.cjs';

export interface SelectionRun {
  readonly root: string;
  readonly runDirectory: string;
  /** Beside the run directory rather than inside it: the fold there reads every name it finds. */
  readonly caseDirectory: string;
  /**
   * Where a worker's case runner writes the task tree of each file it
   * finished. The reporter is handed the same tree; this copy is what the run
   * folds from when a command-line `--reporter` replaced the reporter.
   */
  readonly finishedDirectory: string;
  /**
   * Where the run's sequencer writes the cases a selection skips, for the case
   * runner in each worker to read between collecting a file and running it.
   * See `case-cut.ts`.
   */
  readonly cutFile: string;
  /** When the run, or the rerun a watching runner reopened it for, began: see `runTexts`. */
  startedAt: number;
  /** Where cases write their stories when recording asked for them. */
  readonly story: string | undefined;
  /** The cycle handed to each worker before it opens a story. */
  storyRun: string | undefined;
  /** The cases the selection skips in the files this run kept: each such file is recorded incomplete. */
  readonly cut: Map<string, readonly string[]>;
  readonly modules: Map<ModuleId, CapturedModule>;
  /** Every file whose text every observation depended on, whichever configuration ran it. */
  readonly preconditions: Set<string>;
  /**
   * What each configuration's own tests depended on, keyed by the config file
   * Vite loaded — see `governing-config.ts`.
   */
  readonly configs: Map<string, Set<string>>;
  /** The projects the runner holds, asked at each end of the run; absent until a runner that names them has started. */
  projects: (() => Promise<RunnerProjects>) | undefined;
  /** The configuration that describes the run, once the runner has said which. */
  runConfig: string | undefined;
  readonly mode: InstrumentMode;
  /**
   * Which transformed modules are product source, for a transform that is not
   * in the configuration that decided it.
   *
   * A Vite plugin is an object the wrapper builds and can close over the
   * predicate; an Rspack loader is a path the bundler loads on its own, and
   * loader options cross into the bundler's core as data. So the run carries
   * it, and `defaultInclude` stands until a wrapper says otherwise.
   */
  include: (file: string) => boolean;
  /** Which transformed modules are product source no probe may sit in, carried for the same reason; absent marks none. */
  unprobed: ((file: string) => boolean) | undefined;
  /**
   * Which files are tests, and so cut as well as probed where `include` takes
   * them, carried for the same reason as `include`; absent cuts nothing.
   */
  cadence: ((file: string) => boolean) | undefined;
  /** Where the loaders place the probes, carried for the same reason as `include`. */
  placement: ProbePlacement;
  /** Files this seam generated, which no transform may instrument. */
  readonly shims: Set<string>;
  /**
   * Directories this run created to hold its shims, deepest first. Only these
   * may come off with them: a directory the project already had is the
   * project's, whatever is in it.
   */
  readonly made: Set<string>;
  /**
   * The files a bundler's first loader passed on to be probed after the
   * project's own loaders, until the loader that probes them reaches each one.
   * Any left at the end were never probed: a configuration that carries the
   * first loader without the second.
   */
  readonly awaiting: Set<string>;
  /**
   * Whether this run records per-case crossings: every run does, unless its
   * files run in a page or it records under `loads`, where a module is marked
   * as its file loads it, before any case opens.
   */
  cases: boolean;
  /**
   * Whether the run in progress has been folded.
   *
   * A runner may announce one end through two hooks, and it folds once. A
   * runner that watches starts another run in the same process, and
   * {@link reopenRun} clears this at that start.
   */
  settled: boolean;
  /**
   * Whether the runner runs again in this process. The shims stay on disk
   * until it closes, because every rerun's workers load them.
   */
  watching: boolean;
  /**
   * Whether the run lands on no base: it is one shard of a run, selected or
   * not, set once the runner has said so. See `prepareRecord`.
   */
  alone: boolean;
  /** Whether the run is one shard, which decides the record it reads. */
  sharded: boolean;
  /**
   * Whether the run left test files of the suite out, set once the runner has
   * said so: a shard, a file filter, a selection that skipped files. A name
   * filter leaves no file out. The runs record keeps it (`CommitRuns.part`).
   */
  part: boolean;
  /**
   * The workers the runner ran test files in, set once it has said so: the
   * machine its landing names carries them (`readMachine`).
   * TODO: Rstest, `node --test`, cargo and a wrapped runner do not say them yet.
   */
  workers: number | undefined;
}

const RUNS = Symbol.for('variance-authority.test-selection.runs');

/** The run this snapshot belongs to, minting it the first time anybody asks. */
export function runFor(coverageFile: string, root: string, mode: InstrumentMode): SelectionRun {
  const carrier = globalThis as { [RUNS]?: Map<string, SelectionRun> };
  const runs = (carrier[RUNS] ??= new Map<string, SelectionRun>());
  const found = runs.get(coverageFile);
  if (found !== undefined) return found;
  const run = newRun(coverageFile, root, mode);
  runs.set(coverageFile, run);
  return run;
}

/**
 * A run nobody else can find: its directories beside the snapshot, and the
 * numbering the last fold published.
 *
 * The seams whose halves meet in one process register it with {@link runFor};
 * `runner.ts` hands its halves the run through the environment instead.
 */
export function newRun(coverageFile: string, root: string, mode: InstrumentMode): SelectionRun {
  const id = storyRuns.newRunId();
  const cases = probesRegions(mode);
  const story = cases ? askedForStories(coverageFile) : undefined;
  const runDirectory = resolve(dirname(coverageFile), `.run-${id}`);
  return {
    root,
    runDirectory,
    caseDirectory: `${runDirectory}-cases`,
    finishedDirectory: `${runDirectory}-files`,
    cutFile: `${runDirectory}-cut.json`,
    startedAt: Date.now(),
    story,
    storyRun: story === undefined ? undefined : id,
    cut: new Map<string, readonly string[]>(),
    modules: new Map<ModuleId, CapturedModule>(),
    preconditions: new Set<string>(),
    configs: new Map<string, Set<string>>(),
    projects: undefined,
    runConfig: undefined,
    mode,
    include: defaultInclude,
    unprobed: undefined,
    cadence: undefined,
    placement: 'after-transforms',
    shims: new Set<string>(),
    made: new Set<string>(),
    awaiting: new Set<string>(),
    cases,
    settled: false,
    watching: false,
    alone: false,
    sharded: false,
    part: false,
    workers: undefined,
  };
}

/** Hand the cycle to workers before the first file can open its story. */
export function prepareStoryRun(run: SelectionRun): void {
  if (run.storyRun !== undefined) storyRuns.writeStoryRun(run.runDirectory, run.storyRun);
}

/** Take the cycle the workers used, for the record this run lands. */
export function takeStoryRunField(run: SelectionRun): Pick<RunCoverage, 'storyRun'> {
  const storyRun = run.storyRun === undefined ? undefined : storyRuns.takeStoryRun(run.runDirectory);
  return storyRun === undefined ? {} : { storyRun };
}

/**
 * Open the run for the next end the runner announces: the start of a rerun,
 * at `startedAt`, no later than the runner's first read of a file this cycle.
 *
 * The directories are the ones the workers were handed when the shims were
 * written. The last fold removed them, and each worker recreates the one it
 * writes to, so a rerun's journals are its own.
 */
export function reopenRun(run: SelectionRun, startedAt: number): void {
  if (run.settled && run.storyRun !== undefined) {
    run.storyRun = storyRuns.newRunId();
    prepareStoryRun(run);
  }
  run.settled = false;
  run.startedAt = startedAt;
  // A rerun says again whether it leaves files out; one cycle's filter is not the next one's.
  run.part = false;
}

/** The run a half that was handed only the snapshot's path is taking part in. */
export function runOf(coverageFile: string): SelectionRun | undefined {
  return (globalThis as { [RUNS]?: Map<string, SelectionRun> })[RUNS]?.get(coverageFile);
}

/**
 * Put one of this seam's own modules on disk, and answer with its path.
 *
 * The setup module and the case runner used to be virtual ids a plugin resolved
 * and loaded. Vitest 4 loads both through Vite's module runner, which resolves
 * them before any plugin of the test config is consulted: the ids come back
 * `ERR_MODULE_NOT_FOUND`, and the shape of the failure is the reason this is a
 * file now rather than a special case. The runner one reports *no tests* and
 * still writes an execution index — green, and empty. A real absolute path needs
 * no plugin on any major, and an Rspack build resolves one the same way.
 *
 * Written every time rather than when absent: the source is this package's, so a
 * version bump has to land, and a stale file here would be another release's
 * shim wrapping this one's run. `.mjs`, because the project it lands in may not
 * declare `"type": "module"`.
 *
 * A directory this call had to create is noted on the run, so the run can take
 * it off with its shims — see {@link removeSeamModules}. Left behind, an empty
 * `.variance-authority/` in the project is a trace of a run that has nothing
 * left in it.
 */
export function writeSeamModule(run: Pick<SelectionRun, 'made'>, id: string, source: string): string {
  try {
    return writeShim(run, id, source);
  } catch (error) {
    // Another run that made the directory took it off, empty, between this
    // one finding it and writing into it; this run makes it again, and owns it.
    if (!isErrno(error, 'ENOENT')) throw error;
    return writeShim(run, id, source);
  }
}

/** What every module this seam writes is named after, whichever runner wrote it. */
const SEAM_MODULE = 'test-selection-';
const IGNORE_FILE = '.gitignore';

/**
 * Where a seam's module for `role` in this run goes: `.variance-authority/` in
 * the configuration's directory, named for the run rather than for the seam.
 * These are files on disk, so two processes over one project — a watch run
 * beside a CLI one, or this repository's own integration tests — would otherwise
 * write each other's shim, and a shim carries the directory its journals go to.
 * The run directory already carries a pid and a uuid; the same stamp names it.
 */
export function seamModuleId(configRoot: string, run: SelectionRun, role: 'setup' | 'case-runner' | `global-setup-${string}` | `global-inputs-${string}`): string {
  return resolve(configRoot, '.variance-authority', `${SEAM_MODULE}${role}-${runStamp(run)}.mjs`);
}

/**
 * What the seam's directory says to git: the seam's modules, and this file, are
 * not the change's.
 *
 * A shim is a file the run wrote, not one the change made, and every reader of
 * what a change touched asks git — the scan, the landing of this very run, the
 * review of a head — and git leaves out what an ignore file names. So the
 * directory carries its own, as `.pytest_cache` does, wherever in the checkout
 * the configuration put it and whether or not the project's ignore file names
 * it. It names the seam's modules and nothing else, so a file the project keeps
 * beside them is what it was to git before the run.
 *
 * It is written only where there is none, so an ignore file the project put
 * there is the project's, and it comes off once no seam module is left beside
 * it, so a directory is left as the run found it. The seam knows its own by the
 * first line, which every release writes alike.
 */
const IGNORE_HEADER = '# Written by @variance-authority/sense for the run in progress.\n';
const IGNORE = `${IGNORE_HEADER}${IGNORE_FILE}\n${SEAM_MODULE}*\n`;

function writeShim(run: Pick<SelectionRun, 'made'>, id: string, source: string): string {
  // `mkdirSync` answers with the first directory it had to create, and with
  // nothing when every one was there: whether this run made it is that answer.
  const first = mkdirSync(dirname(id), { recursive: true });
  if (first !== undefined) {
    for (let made = dirname(id); ; made = dirname(made)) {
      run.made.add(made);
      if (made === first || made === dirname(made)) break;
    }
  }
  // Before the shim, so no reader sees the shim and not the rule; and again
  // after it, because another run's end may have taken the rule off in between
  // — see {@link removeIgnoreFile}.
  writeIgnoreFile(dirname(id));
  writeFileSync(id, source, 'utf8');
  writeIgnoreFile(dirname(id));
  leaveOnExit(run, id);
  return id;
}

/** Shims on disk that no end of their run has taken off yet, with the run that wrote each. */
const onDisk = new Map<string, Pick<SelectionRun, 'made'>>();
let exitHooked = false;

/**
 * Take `id` off when the process exits, if nothing took it off before.
 *
 * The shims are written while the configuration is evaluated, and the end of
 * the run is what takes them off: the fold, or the server closing. A runner
 * that fails between the two exits with neither — Vitest rejecting a typecheck
 * it could not start calls no reporter and closes no server — and the files it
 * leaves in the project are a trace of a run that recorded nothing. The exit
 * is the one end every such failure still reaches, and taking a file off is
 * synchronous, so it can happen there.
 */
function leaveOnExit(run: Pick<SelectionRun, 'made'>, id: string): void {
  if (!exitHooked) {
    exitHooked = true;
    process.once('exit', () => {
      for (const [shim, owner] of onDisk) removeSeamModules(owner, [shim]);
    });
  }
  onDisk.set(id, run);
}

/**
 * Take this seam's modules off disk, and every directory the run made for them
 * that they leave empty.
 *
 * `rmdir` refuses a directory that holds anything, which is the whole of the
 * emptiness check: a shim of a run still going, or a file somebody put there,
 * keeps the directory where it is, and a later call tries again.
 *
 * The directories are tidied, not required gone: an empty one left on disk is
 * a trace nothing reads, so a run whose tests passed does not fail over one the
 * platform would not let go of — a lock, a scanner, a read-only mount.
 */
export function removeSeamModules(run: Pick<SelectionRun, 'made'>, shims: Iterable<string>): void {
  const held = new Set<string>();
  for (const shim of shims) {
    rmSync(shim, { force: true });
    onDisk.delete(shim);
    held.add(dirname(shim));
  }
  for (const directory of held) removeIgnoreFile(directory);
  for (const directory of run.made) {
    try {
      rmdirSync(directory);
    } catch (error) {
      // Still holding something, or held by the platform: it stays on the run,
      // and a later call tries again.
      if (!isErrno(error, 'ENOENT')) continue;
    }
    run.made.delete(directory);
  }
}

/** Put the seam's ignore file in `directory`, unless one is there: the seam's, or the project's. */
function writeIgnoreFile(directory: string): void {
  try {
    writeFileSync(resolve(directory, IGNORE_FILE), IGNORE, { encoding: 'utf8', flag: 'wx' });
  } catch (error) {
    if (!isErrno(error, 'EEXIST')) throw error;
  }
}

/**
 * Take this seam's ignore file out of `directory` once no seam module is left
 * there. Another run's shim beside it keeps it, and that run's end takes it.
 *
 * Another run can find the file, and so not write it, between the look and the
 * removal. Each side looks again after it acts — the writer once its shim is
 * down, this once the file is gone — and puts the file back if it finds a shim,
 * so whichever acts last leaves the rule beside it.
 */
function removeIgnoreFile(directory: string): void {
  const file = resolve(directory, IGNORE_FILE);
  const holdsShim = (): boolean => readdirSync(directory).some((entry) => entry.startsWith(SEAM_MODULE));
  try {
    if (holdsShim() || !readFileSync(file, 'utf8').startsWith(IGNORE_HEADER)) return;
    rmSync(file);
    if (holdsShim()) writeIgnoreFile(directory);
  } catch {
    // Tidied, not required gone, for the reason the directories are.
  }
}

function isErrno(error: unknown, code: string): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === code;
}

/** The pid-and-uuid stamp a run names its directories and its shims after. */
function runStamp(run: SelectionRun): string {
  return basename(run.runDirectory).replace(/^\.run-/, '');
}
