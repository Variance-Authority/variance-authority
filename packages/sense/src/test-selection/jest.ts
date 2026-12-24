/**
 * Journey coverage and test selection for Jest, arranged for a runner whose
 * transform runs in a worker it forks.
 *
 * Vitest hands one plugin a `transform` hook and a reporter in one process, so
 * the blocks a transform found can sit in a `Map` until the reporter reads them.
 * Jest transforms inside `jest-worker` children, caches the transformed text on
 * disk keyed by content, and on a warm run never calls the transformer at all.
 * So the three halves here never share memory, and the seam is three files the
 * configuration names by path:
 *
 * - [`jest-transform.ts`](./jest-transform.ts) wraps the project's own
 *   transformer and places probes on the file as Jest read it, before the
 *   project's transformer runs. A warm run pays neither the transform nor the
 *   parse, and nothing about what the probes mean is written: the fold cuts
 *   each file again from the text its probes report.
 * - [`jest-setup.cts`](./jest-setup.cts) runs inside each test file's sandbox,
 *   gives every instrumented module the log it writes into, and writes one
 *   journal per test file to disk in `afterAll`. Nothing crosses the worker's IPC channel,
 *   which is where a coverage map of the whole run goes out of memory.
 * - [`jest-reporter.ts`](./jest-reporter.ts) names the run directory before the
 *   workers fork. A journey-only run seals its journals for a post-Jest fold;
 *   a test-selection run still folds its file-level journals into its snapshot.
 */

import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { InstrumentMode } from '../instrument/index.js';
import { probesRegions } from '../instrument/identity.js';
import type { ProbePlacement } from './instrumented-modules.js';
import { configuredPath, ownRoot, projectRoot, setupPaths } from './jest-config-paths.js';
import { mergedTransform } from './jest-preset.js';
import { SELECTION_RUNTIME, selecting } from './jest-runtime-config.js';
import { placingSequencer } from './jest-placing.js';
import { projectNamed } from './jest-projects.js';
import { placingPaths, selectingFilter } from './jest-selection.js';
import { handedRecord } from './nearest-record.js';
import { recordFileFor } from './record-location.js';
import { recordsAlone } from './mainline-layer.js';
import { repositoryRoot } from './repository-root.js';
import { shardArgument } from './shard-placement.js';
import { askedSelection, handedReadingFile, landingTimes, orderingTimes, refuseUnhandedShard } from './selection-environment.js';
import { changeHops } from './change-hops.js';
import type { SuiteSelection } from './suite-selection.js';

export interface JestTestSelectionOptions {
  /**
   * A directory inside the repository; defaults to `rootDir`, then the current
   * directory. Names are relative to the checkout it sits in, never to it, and
   * relative option paths resolve against it.
   */
  readonly root?: string;
  /** Persisted coverage index. Defaults to the repository's cache. */
  readonly coverageFile?: string;
  /**
   * The suite this run is, as the root `variance.config.json` declares it under
   * `suites`. Required once several are declared, the only one when one is,
   * and refused beside `coverageFile`.
   */
  readonly suite?: string;
  /**
   * Additional files whose contents are preconditions of every test observation.
   * Jest transforms these files normally but Sense does not place probes in them,
   * because a precondition may run before the collector exists.
   *
   * The configured environment and setup files are declared already; the config
   * file is not, because Jest hands no transformer or reporter the path it
   * loaded — its global and project configs carry what the file said, never
   * where it was. Name the config file here, and any local module it imports.
   * Each entry is the path of one file that exists before the run starts; any
   * other entry fails the run before any test starts.
   */
  readonly preconditions?: readonly string[];
  /**
   * Globs naming product source no probe may sit in: a module whose functions
   * cross into a page as text, where the first probe would throw. Relative
   * globs resolve against the root; a module matches
   * under the path Jest hands the transform or the source its map names, and
   * a glob that opens on `!` leaves out what it matches, as in `testMatch`. Each
   * is marked as loaded at its end instead of probed, and an edit to it
   * selects every test that loaded it.
   */
  readonly unprobed?: readonly string[];
  /**
   * `presence`, the default, probes every arrival region; `entries` probes
   * modules and functions only, so a suite reads it no finer than
   * `function-use`. Both record which functions ran before the file's first
   * test. `loads` probes nothing: each module runs with one line after its own
   * text, the record says which files each test loaded, and a change to a file
   * selects every test that loaded it. Under it `cadence` is off, whatever it
   * says.
   */
  readonly mode?: InstrumentMode;
  /**
   * Where the probes go: after the project's transformer, through the map it
   * returns, the default; or `before-transforms`, in the file as read, one
   * parse and no map, for a suite whose transformer only strips types or JSX.
   */
  readonly placement?: ProbePlacement;
  /**
   * Follow each case through the async context, and name the cases whose work
   * outlived them.
   *
   * Without it, the case recording assumes what a suite almost always is: one case at a
   * time. The case running now is a variable, the probe reads a closure slot
   * for it, and per-case recording costs what the per-file recording costs. A
   * second case opening while one is still open records that file whole rather
   * than guessing, because the guess charges one case's crossings to another and a
   * case credited with less than it reached is a case a change can skip.
   *
   * With it, each case gets an async context instead, which follows its
   * continuations wherever they settle and gives concurrent cases a bucket
   * each. Reading which continuation is running costs 4.7 nanoseconds a
   * crossing over the variable, which a microbenchmark separates and a real
   * suite does not: over zod's 5,656 cases the crossing count predicts 0.2%,
   * and the runs do not resolve it. What you buy for it is the list of cases
   * that made a crossing after they had settled, printed when the file ends:
   * the tests
   * that are still running when the next one starts.
   *
   * Turn it on to find those, and to record a suite that is deliberately
   * concurrent. Leave it off the rest of the time.
   */
  readonly continuations?: boolean;
  /**
   * Whether each statement of a test or a hook is cut, so the record says which
   * line of the test first reached each region its case entered. On by default.
   * The cut is one call per statement the test runs, and it reaches the record
   * only as a line per case; turn it off to record a suite exactly as it ran
   * before cuts existed.
   */
  readonly cadence?: boolean;
  /**
   * The selection this run is handed, read once when Jest first filters what
   * it found. A `filter` drops what it may skip after the project's own, and
   * stderr says `selected N of M`. Absent, `VARIANCE_AUTHORITY_SINCE` asks for
   * the one `variance select` reads, and with that unset every file runs. A
   * selection that keeps no file exits 0; a run no project found a file for
   * fails, as Jest fails it, unless the configuration or the command line lets
   * it pass.
   */
  readonly selection?: () => Promise<SuiteSelection>;
}

/** Record per-test journeys from Jest without creating a test-selection snapshot. */
export interface JestJourneyCoverageOptions {
  /**
   * A directory inside the repository; defaults to `rootDir`, then the current
   * directory. Names are relative to the checkout it sits in, never to it, and
   * relative option paths resolve against it.
   */
  readonly root?: string;
  /** Native per-test journey artifact written by `variance journeys finalize` after Jest. */
  readonly journeyFile: string;
  /** Files Jest transforms before the probe log exists; transformed, but never probed. */
  readonly preconditions?: readonly string[];
  /** Probe recipe. Defaults to every arrival region. */
  readonly mode?: InstrumentMode;
  /** Follow deliberately concurrent tests through their async contexts. */
  readonly continuations?: boolean;
  /**
   * Directories where processes beyond a fence write what they ran under a
   * case's journey id, as part frames (`.vac`). Read when the run is
   * finalized, never while it runs.
   */
  readonly parts?: readonly string[];
  /**
   * A module whose export is the application's tracing, told to carry each
   * case's journey as its trace id: `module.exports = sentry(Sentry)` after
   * `Sentry.init`, or `openTelemetry(api)` after the SDK is registered, both
   * from `@variance-authority/sense/case-journey`.
   *
   * It is required once per worker, outside every test file's sandbox, because
   * an SDK hooks `fetch` for the whole process: initialized again in each
   * file, the first file's hooks outlive it and the next file's requests carry
   * the wrong trace. The project's `testEnvironment`, or the one a test file's
   * `@jest-environment` docblock names, still runs, and so does its `runtime`.
   */
  readonly trace?: string;
}

/** The subset of a Jest configuration this seam reads and rewrites. */
export interface JestConfig {
  readonly rootDir?: string;
  readonly cacheDirectory?: string;
  readonly testEnvironment?: string;
  readonly setupFiles?: readonly string[];
  readonly setupFilesAfterEnv?: readonly string[];
  readonly reporters?: ReadonlyArray<string | readonly [string, Record<string, unknown>]>;
  readonly transform?: Readonly<Record<string, string | readonly [string, Record<string, unknown>]>>;
  readonly projects?: ReadonlyArray<string | JestConfig>;
  readonly [key: string]: unknown;
}

/** What one transform entry hands the wrapping transformer. */
export interface SelectionTransformerConfig {
  readonly root: string;
  /** The project's `rootDir`, which `transformer` is resolved from as Jest resolves it; `root` when absent. */
  readonly rootDir?: string;
  /** The runtime Jest constructs for each test file, readied before Jest loads the file's environment. */
  readonly runtime?: string;
  /** The transformer this one wraps, as the configuration spelled it; absent runs plain JavaScript. */
  readonly transformer?: string | readonly [string, Record<string, unknown>];
  /** Absolute paths Jest evaluates before `setupFiles` can install the probe collector. */
  readonly exclude?: readonly string[];
  /** Absolute globs naming the modules marked as loaded rather than probed. */
  readonly unprobed?: readonly string[];
  /** The probe recipe; `presence` when absent. */
  readonly mode?: InstrumentMode;
  /** Where the probes go; `after-transforms` when absent. */
  readonly placement?: ProbePlacement;
  /** Whether test files are cut, statement by statement; they are unless this is `false`. */
  readonly cadence?: boolean;
}

/** What the reporter is handed. */
export interface SelectionReporterConfig {
  readonly root: string;
  readonly coverageFile: string;
  /**
   * Absolute paths of every project's setup and environment files and every
   * declared precondition: what a test rests on when Jest did not say which
   * project ran it.
   */
  readonly preconditions: readonly string[];
  /** Absolute paths of the preconditions declared for every test, whichever project ran it. */
  readonly declared?: readonly string[];
  /** Every project of the configuration as it was written, those `--selectProjects` leaves out included. */
  readonly projects?: readonly JestConfig[];
  /** The probe recipe the transforms placed; `presence` when absent. */
  readonly mode?: InstrumentMode;
  /** Whether that recording follows each case through the async context, and names the runaways. */
  readonly continuations?: boolean;
  /** Whether the run drops what a selection skips. A shard of a run that does not records alone. */
  readonly selected?: true;
}

/** What the reporter is handed when it records journeys and nothing else. */
interface JourneyReporterConfig {
  readonly root: string;
  readonly journeyFile: string;
  readonly mode?: InstrumentMode;
  readonly continuations?: boolean;
  readonly parts?: readonly string[];
}

/** The variable the reporter sets before workers fork, and the setup file reads. */
export const RUN_DIRECTORY_VARIABLE = 'VARIANCE_AUTHORITY_TEST_SELECTION_RUN';

/**
 * The variable that both names where case frames go and says they are wanted.
 *
 * Set beside the run directory, before the workers fork, and read twice in the
 * sandbox: once by `jest-globals.cts`, which has to choose its collector before
 * the first probe resolves, and once by `jest-setup.cts`, which writes there.
 * One variable rather than a flag and a path, because a collector that scoped
 * its log by case and a writer with nowhere to put them is a suite paying for an
 * answer nobody reads.
 */
export const CASE_DIRECTORY_VARIABLE = 'VARIANCE_AUTHORITY_TEST_SELECTION_CASES';

/**
 * Set beside it when the case scope is an async context rather than a
 * variable, read once by `jest-globals.cts` when it picks a collector.
 *
 * A separate variable rather than a second value in the first, because the two
 * answer different questions — *is anything per-case recorded* and *how is the
 * case bracket held* — and a path that also encodes a mode is a path a reader
 * has to parse before believing.
 */
export const CONTINUATIONS_VARIABLE = 'VARIANCE_AUTHORITY_TEST_SELECTION_CONTINUATIONS';

/**
 * Set beside them when the run asked for stories, to the directory they go to,
 * and read once by `jest-globals.cts`, which installs the tap with its
 * collector. Mirrors `STORY_VARIABLE` for the sandbox, which cannot resolve a
 * cache directory.
 */
export const STORY_DIRECTORY_VARIABLE = 'VARIANCE_AUTHORITY_TEST_SELECTION_STORY';

/**
 * The global a project's sandbox reads its own name from, set in that project's
 * `globals` and read by `jest-setup.cts` when it names a case.
 *
 * Through `globals` because a worker learns which project it runs a file for
 * from nothing else the sandbox can reach: `expect.getState()` names the file
 * and the case, and the same file under two projects is the same path.
 */
const PROJECT_GLOBAL = 'variance-authority.project';

/** Jest's pattern for the modules it transforms when nothing is configured. */
const DEFAULT_PATTERN = '\\.[jt]sx?$';

const here = (name: string): string => fileURLToPath(new URL(name, import.meta.url));

/** The three modules a Jest configuration names, by absolute path. */
export const SELECTION_TRANSFORM = here('./jest-transform.js');
export const SELECTION_GLOBALS = here('./jest-globals.cjs');
export const SELECTION_SETUP = here('./jest-setup.cjs');
export const SELECTION_REPORTER = here('./jest-reporter.js');
export { SELECTION_RUNTIME };
/** This package, which automock would stub under the collector its setup file installs. */
const UNMOCKED = here('../').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Add source instrumentation, test-file attribution, and coverage persistence to
 * an ordinary Jest configuration.
 *
 * ```js
 * // jest.config.mjs
 * import { withTestSelection } from '@variance-authority/sense/jest';
 *
 * export default withTestSelection({
 *   testEnvironment: 'jsdom',
 *   transform: { '\\.[jt]sx?$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript', tsx: true } } }] },
 * });
 * ```
 *
 * Everything the configuration already had stays. Its `setupFiles` keep their
 * order and gain one file at the start — the probe log's root every probe
 * resolves, which has to be there before a setup file of the project's loads
 * an instrumented module — and its `setupFilesAfterEnv` keep theirs and gain
 * the journal writer at the end; its `reporters` keep theirs and gain one at
 * the end, and a configuration with none keeps Jest's default reporter. Every `transform` entry is kept and
 * wrapped: the project's transformer still runs first, on the same pattern with
 * the same options, and probes land on what it produced. A preset's are merged
 * in as Jest merges them and wrapped the same way. With none at all it gets what
 * Jest would have given it, `babel-jest` over Jest's default pattern; one that
 * set `transform: {}` to run plain JavaScript is instrumented directly.
 */
export function withTestSelection(
  config: JestConfig = {},
  options: JestTestSelectionOptions = {},
): JestConfig {
  const rootDir = resolve(options.root ?? config.rootDir ?? process.cwd());
  const root = repositoryRoot(rootDir);
  const coverageFile = recordFileFor(root, rootDir, options);
  const inline = inlineProjects(config, rootDir);
  const mode = options.mode;
  const declared = (options.preconditions ?? []).map((file) => resolve(rootDir, file));
  // A negated glob stays negated: `!` is Jest's, not part of the path.
  const unprobed = options.unprobed?.map((glob) =>
    glob.startsWith('!') ? `!${resolve(rootDir, glob.slice(1))}` : resolve(rootDir, glob));
  const placing = { mode, unprobed, placement: options.placement };
  // Under `loads` no region is probed for a line of a test to have reached first.
  const cadence = options.cadence !== false && probesRegions(mode);
  const projects = inline?.map((project) =>
    selecting(instrumented(project, root, projectRoot(project, rootDir), placing, declared, cadence), root, undefined));
  const preconditions = [
    ...setupPaths(config, rootDir),
    ...(inline ?? []).flatMap((project) => setupPaths(project, projectRoot(project, rootDir))),
    ...declared,
  ];
  const reporter: SelectionReporterConfig = {
    root,
    coverageFile,
    preconditions: [...new Set(preconditions)],
    ...(inline === undefined ? {} : { projects: inline }),
    ...(declared.length === 0 ? {} : { declared }),
    ...(mode === undefined ? {} : { mode }),
    ...(options.continuations === true ? { continuations: true } : {}),
  };
  // A shard handed a read reads it, beneath what it or its earlier wave ran.
  // Whether the run is one is Jest's resolved `shard`, which the sequencer is
  // made with before anything asks for the selection.
  let alone = false;
  // Under a `--testSequencer` of the command line's, the command line is all that says so.
  let sharded = shardArgument(process.argv) !== undefined;
  const request = { root, from: rootDir, ...(options.suite === undefined ? {} : { suite: options.suite }) };
  // Jest filters one project at a time. The shared budget prices known tests without a partial collection.
  const own = askedSelection(options.selection, () => coverageFile, request);
  const handed = askedSelection(options.selection, () => coverageFile, { ...request, beneath: true });
  const selection = own && handed && (async () => {
    if (sharded) refuseUnhandedShard(options.selection);
    return (alone ? handed : own)();
  });
  const asked = { ...request, byFile: options.coverageFile !== undefined };
  const times = () => landingTimes(coverageFile, { ...asked, ...(alone ? { beneath: true } : {}) })();

  return {
    ...(projects === undefined ? selecting(instrumented(config, root, ownRoot(config, rootDir), placing, declared, cadence), root, undefined) : config),
    rootDir: config.rootDir ?? rootDir,
    ...(projects === undefined ? {} : { projects }),
    ...placingSequencer(config, {
      root, rootDir, times, ordering: orderingTimes(coverageFile, asked), hops: (read) => changeHops(root, read, rootDir, handedReadingFile()),
      ...(selection === undefined ? {} : { placing: placingPaths }),
      sharded: (asked) => {
        sharded = asked;
        alone = recordsAlone(asked, selection !== undefined, handedRecord(root, coverageFile));
      },
    }),
    ...(selection === undefined ? {} : selectingFilter(config, {
      root, rootDir, selection, cutFile: resolve(dirname(coverageFile), `.cut-${process.pid}-${randomUUID()}.json`),
    })),
    reporters: [...(config.reporters ?? ['default']), [SELECTION_REPORTER, { ...reporter, ...(selection === undefined ? {} : { selected: true }) }]],
  };
}

/**
 * Record the arrival regions entered by each Jest test as a native journey
 * artifact, without reading or writing a test-selection snapshot.
 */
export function withJourneyCoverage(
  config: JestConfig,
  options: JestJourneyCoverageOptions,
): JestConfig {
  const rootDir = resolve(options.root ?? config.rootDir ?? process.cwd());
  const root = repositoryRoot(rootDir);
  const inline = inlineProjects(config, rootDir);
  const declared = (options.preconditions ?? []).map((file) => resolve(rootDir, file));
  const trace = options.trace === undefined ? undefined : configuredPath(options.trace, rootDir)[0];
  if (options.trace !== undefined && trace === undefined) {
    throw new Error(`trace ${JSON.stringify(options.trace)} is not a path: name the module that exports your tracing, as ./… or <rootDir>/…`);
  }
  const journeyProject = (project: JestConfig, at: string): JestConfig =>
    selecting(instrumented(project, root, at, { mode: options.mode, unprobed: undefined }, declared, false), root, trace);
  const projects = inline?.map((project) => journeyProject(project, projectRoot(project, rootDir)));
  const reporter: JourneyReporterConfig = {
    root,
    journeyFile: resolve(rootDir, options.journeyFile),
    ...(options.mode === undefined ? {} : { mode: options.mode }),
    ...(options.continuations === true ? { continuations: true } : {}),
    ...(options.parts === undefined ? {} : { parts: options.parts.map((part) => resolve(rootDir, part)) }),
  };

  return {
    ...(projects === undefined ? journeyProject(config, ownRoot(config, rootDir)) : config),
    rootDir: config.rootDir ?? rootDir,
    ...(projects === undefined ? {} : { projects }),
    reporters: [...(config.reporters ?? ['default']), [SELECTION_REPORTER, { ...reporter }]],
  };
}

/** The object's projects, each `rootDir` absolute as the wrap hands it to Jest. */
function inlineProjects(config: JestConfig, rootDir: string): readonly JestConfig[] | undefined {
  return config.projects?.map((project) => {
    if (typeof project === 'string') {
      throw new Error(
        `the Jest project named by path ${JSON.stringify(project)} cannot be instrumented: ` +
          'a project\'s `transform` and setup files are its own, and a path is read by Jest after ' +
          'this returns. Spell the project inline in `projects`, and every one of them is instrumented.',
      );
    }
    return { ...project, rootDir: projectRoot(project, rootDir) };
  });
}

/**
 * The halves of a configuration Jest reads per project: the transform that
 * places the probes and the two setup phases that install the probe log and
 * write the journal. Reporters are the run's, not a project's — Jest ignores
 * a project's — so they are added once, above.
 */
function instrumented(
  config: JestConfig,
  root: string,
  rootDir: string,
  { mode, unprobed, placement }: {
    readonly mode: InstrumentMode | undefined;
    readonly unprobed: readonly string[] | undefined;
    readonly placement?: ProbePlacement | undefined;
  },
  declared: readonly string[],
  cadence: boolean,
): JestConfig {
  const named = mergedTransform(config, rootDir);
  const configured = named === undefined
    ? { [DEFAULT_PATTERN]: 'babel-jest' }
    : Object.keys(named).length === 0
      ? { [DEFAULT_PATTERN]: undefined }
      : named;
  const exclude = [...new Set(declared)];
  const transform = Object.fromEntries(
    Object.entries(configured).map(([pattern, transformer]): [string, readonly [string, Record<string, unknown>]] => [
      pattern,
      [
        SELECTION_TRANSFORM,
        {
          root,
          // These options enter Jest's cache key, so an equal `rootDir` stays out and a warm cache survives.
          ...(rootDir === root ? {} : { rootDir }),
          runtime: SELECTION_RUNTIME,
          ...(transformer === undefined ? {} : { transformer }),
          ...(exclude.length === 0 ? {} : { exclude }),
          ...(unprobed === undefined ? {} : { unprobed }),
          ...(mode === undefined ? {} : { mode }),
          ...(placement === undefined ? {} : { placement }),
          ...(cadence ? {} : { cadence: false }),
        },
      ],
    ]),
  );

  const project = projectNamed(config['displayName']);
  return {
    ...config,
    rootDir,
    transform,
    ...(project === undefined ? {} : { globals: { ...(config['globals'] as object | undefined), [PROJECT_GLOBAL]: project } }),
    setupFiles: [SELECTION_GLOBALS, ...(config.setupFiles ?? [])],
    setupFilesAfterEnv: [...(config.setupFilesAfterEnv ?? []), SELECTION_SETUP],
    unmockedModulePathPatterns: [...(config['unmockedModulePathPatterns'] as string[] | undefined ?? []), UNMOCKED],
  };
}

