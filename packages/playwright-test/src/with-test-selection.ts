/**
 * One place to say what this run records, instead of two that have to agree.
 *
 * The recording fixtures and the reporter read the same values — the root,
 * the cache, the coverage index, the probe recipe — and a configuration that spells them twice is a
 * configuration where they can differ. A mismatch is not an error anybody
 * sees: the workers stage crossings recorded against one root and the fold
 * resolves them against another, and the result is a record written under
 * paths no later run will ask about.
 *
 * ```ts
 * // playwright.config.ts
 * import { withTestSelection } from '@variance-authority/playwright-test';
 *
 * export default defineConfig(withTestSelection({
 *   projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
 * }, { preconditions: ['tsconfig.json'] }));
 * ```
 *
 * Every project is given the recording, because a project is a second run of
 * the same specs and a project the wrapper skipped would drive the page
 * without draining it. The reporter is the run's rather than a project's —
 * Playwright folds once — so it is added once, at the top.
 */

import { existsSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, parse, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ExecutionRecording } from './execution-recording.js';
import { stagingDirectory, watchStarted } from '@variance-authority/sense/journal';
import { askedSelection, handedRecord, refuseUnhandedShard } from '@variance-authority/sense/selection-run';
import { recordFileFor } from '@variance-authority/sense/record-location';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { shardArgument, type SuiteSelection } from '@variance-authority/sense/suites';
import { SELECTION_SETUP, SetupFiles, SkippedFiles, selectFiles } from './file-selection.js';
import { flagged, runMode } from './run-scope.js';
import { installedPlaywright, namedByOthers, playwrightFrom, reporterArgument, shardRefusal, type PlaywrightShard } from './whole-file-shard.js';

/** The reporter entry, by the specifier a configuration names it with. */
export const SELECTION_REPORTER = '@variance-authority/playwright-test/reporter';

/** The Babel plugin that cuts each spec, by the path Playwright `require`s it from. */
const CADENCE_PLUGIN = fileURLToPath(new URL('./cadence-babel.cjs', import.meta.url));

/**
 * The compiled sense package the plugin requires, as a glob Playwright's
 * transpiler leaves alone. Playwright compiles every file outside
 * `node_modules` it `require`s as CommonJS, and sense is ES modules: linked
 * into a workspace, its real path is outside `node_modules`, and the plugin
 * would not load.
 */
const SENSE_DIST = `**/${dirname(dirname(realpathSync(createRequire(import.meta.url).resolve('@variance-authority/sense/instrument'))))
  .split(sep)
  .join('/')
  .replace(/^\//u, '')}/**`;

/** A `testIgnore` or `testMatch`, as Playwright takes one. */
type FilePatterns = string | RegExp | ReadonlyArray<string | RegExp>;

/** The subset of a Playwright configuration this reads and rewrites. */
export interface PlaywrightSelectionConfig {
  readonly use?: object;
  readonly reporter?: string | ReadonlyArray<readonly [string, unknown?]>;
  readonly projects?: ReadonlyArray<{ readonly name?: string; readonly use?: object; readonly testIgnore?: FilePatterns; readonly dependencies?: readonly string[]; readonly teardown?: string }>;
  readonly testIgnore?: FilePatterns;
  readonly globalSetup?: string | readonly string[];
  readonly shard?: PlaywrightShard | null;
  readonly build?: { readonly external?: readonly string[] };
  readonly '@playwright/test'?: { readonly babelPlugins?: readonly unknown[] };
}

/** What `withTestSelection` is told: where the record goes, and what the run selects by. */
export interface TestSelection extends ExecutionRecording {
  /**
   * The selection this run is handed, read once before Playwright collects a
   * file. Each project's `testIgnore` drops what it skips, after the
   * project's own patterns, and stderr says `selected N of M`. Absent,
   * `VARIANCE_AUTHORITY_SINCE` asks for the one `variance select` reads, and
   * with that unset every file runs.
   */
  readonly selection?: () => Promise<SuiteSelection>;
}

/**
 * Turn recording on for every project in a Playwright configuration, add the
 * reporter that folds what the workers staged, and, given a since commit, run
 * only the files the selection keeps (`selectingFiles`). Everything the
 * configuration had stays: its reporters in their order, Playwright's default
 * (`dot` on CI, `list` elsewhere) named when it had none, and its `babelPlugins` ahead of the cadence cut
 * (`cutSpecs`).
 *
 * The application still needs `testSelectionProbes()` from
 * `@variance-authority/sense/journal`. A shard nothing would place by whole
 * files is refused here, before anything starts (`refuseShard`).
 */
export function withTestSelection<Config extends object = PlaywrightSelectionConfig>(
  config: Config & PlaywrightSelectionConfig = {} as Config & PlaywrightSelectionConfig,
  options: TestSelection = {},
): Config {
  const { selection, ...recording } = options;
  refuseShard(config.shard as PlaywrightShard | null | undefined);
  // Playwright reads an array `reporter` as tuples and refuses a bare name in one, so the
  // entries the wrapper writes are tuples; an array the configuration holds is Playwright's to judge.
  const reporters: ReadonlyArray<readonly [string, unknown?]> =
    config.reporter === undefined
      ? // Playwright's `defaultReporter`: `process.env.CI ? 'dot' : 'list'`.
        [[process.env['CI'] ? 'dot' : 'list']]
      : typeof config.reporter === 'string'
        ? [[config.reporter]]
        : config.reporter;
  const compile = config['@playwright/test'] as { readonly babelPlugins?: readonly unknown[] } | undefined;
  const build = config['build'] as { readonly external?: readonly string[] } | undefined;
  const drop = selectingFiles(config, recording, selection);
  // `--no-deps` runs no project for another, so there a setup project is selected as any other is.
  const setups = flagged(process.argv, '--no-deps') ? new Set<string>() : namedByOthers(config.projects ?? []);
  if (recording.cadence === false) uncutSpecs();
  watchWorker();
  return {
    ...config,
    ...(drop === undefined
      ? {}
      : { globalSetup: [SELECTION_SETUP, ...listed(config.globalSetup)], testIgnore: [...listed(config.testIgnore), drop] }),
    ...(recording.cadence === false
      ? {}
      : {
          ...cutSpecs(compile),
          build: { ...build, external: [...(build?.external ?? []), SENSE_DIST] },
        }),
    use: { ...config.use, varianceExecution: recording },
    ...(config.projects === undefined
      ? {}
      : {
          projects: config.projects.map((project) => ({
            ...project,
            use: { ...project.use, varianceExecution: recording },
            ...(drop === undefined ? {} : ignoring(project, config.testIgnore, drop, setups)),
          })),
        }),
    reporter: [...reporters, [SELECTION_REPORTER, { ...recording }] as const],
  };
}

/**
 * Watch what a worker's specs start. Here, because a worker reads the
 * configuration before it loads a spec, and a spec may start a program as it is
 * loaded; the main process loads specs to list them and runs none.
 */
function watchWorker(): void {
  const stage = stagingDirectory();
  if (process.env['TEST_WORKER_INDEX'] !== undefined && stage !== undefined) watchStarted(stage);
}

/** What decides whether a configuration selects, read from the process unless a test says otherwise. */
export interface SelectingProcess {
  readonly argv?: readonly string[];
  readonly env?: NodeJS.ProcessEnv;
  readonly say?: (line: string) => void;
}

/**
 * The `testIgnore` pattern that drops what the selection skips, with the
 * selection asked for in this process, or nothing when the run does not
 * select: no since commit and no selection handed in, a process that is not
 * the main one of a `playwright test`, watch and UI mode, `--list`, and a
 * configuration already wrapped, which selects once.
 */
export function selectingFiles(
  config: PlaywrightSelectionConfig,
  recording: ExecutionRecording,
  handed: (() => Promise<SuiteSelection>) | undefined,
  { argv = process.argv, env = process.env, say = (line) => process.stderr.write(`${line}\n`) }: SelectingProcess = {},
): SkippedFiles | undefined {
  if (listed(config.testIgnore).some((pattern) => pattern instanceof SkippedFiles)) return undefined;
  // A worker evaluates the configuration again; the main process has already
  // dropped the files, and the reporter, `show-report` and `merge-reports`
  // collect none. `argv[2]` is the command the `playwright` binary was given,
  // the only process shape that collects files.
  if (env['TEST_WORKER_INDEX'] !== undefined || argv[2] !== 'test') return undefined;
  const start = resolve(recording.root ?? process.cwd());
  const root = repositoryRoot(start);
  const suite = recording.suite === undefined ? {} : { suite: recording.suite };
  // Noted against the record the reporter folds into, which names it as the record this run started from.
  // Playwright reads the selection in global setup before spec discovery, so it supplies no collection.
  const landing = () => recordFileFor(root, start, recording);
  const request = { root, from: start, ...suite };
  const asked = askedSelection(handed, landing, request, env, say);
  if (asked === undefined) return undefined;
  const mode = runMode(argv, env);
  if (mode === 'watch') {
    say('variance-authority: watch mode does not select');
    return undefined;
  }
  if (mode === 'list') {
    say('variance-authority: --list runs no global setup, where the selection is read, so nothing is selected');
    return undefined;
  }
  selectFiles(root, async (sharded) => {
    if (sharded) refuseUnhandedShard(handed, env);
    // A shard handed a record reads it, beneath what an earlier pass ran.
    const beneath = sharded && handedRecord(root, landing());
    const read = beneath ? askedSelection(handed, landing, { ...request, beneath }, env, say) : undefined;
    return (read ?? asked)();
  });
  return new SkippedFiles();
}

/**
 * What `project` ignores once the run selects. Its own `testIgnore` replaces
 * the top level's rather than adding to it, so a project without one takes the
 * top level's, `drop` included; a setup project always gets its own, which drops nothing.
 */
function ignoring(
  project: { readonly name?: string; readonly testIgnore?: FilePatterns },
  top: FilePatterns | undefined,
  drop: SkippedFiles,
  setups: ReadonlySet<string>,
): { readonly testIgnore?: FilePatterns } {
  if (setups.has(project.name ?? '')) return { testIgnore: [...listed(project.testIgnore ?? top), new SetupFiles()] };
  return project.testIgnore === undefined ? {} : { testIgnore: [...listed(project.testIgnore), drop] };
}

/** A configuration value that is one or a list of them, as a list. */
function listed<Value>(value: Value | readonly Value[] | undefined): readonly Value[] {
  return value === undefined ? [] : Array.isArray(value) ? value : [value as Value];
}

/**
 * Give Playwright the cadence cut, by the one route its version reads: what
 * goes in the configuration, or nothing and the environment, whose pair its
 * workers inherit. Both at once make Babel refuse two parser overrides, and the
 * pair reaches no ES module spec on the oldest Playwright this package takes.
 */
function cutSpecs(compile: { readonly babelPlugins?: readonly unknown[] } | undefined): object {
  // A worker's argv names no configuration, so it reads the main process's choice.
  const inherited = process.env['TEST_WORKER_INDEX'] !== undefined;
  const transformed = inherited
    ? process.env['PW_TEST_SOURCE_TRANSFORM'] === CADENCE_PLUGIN
    : playwrightFrom(63, installedPlaywright(configDirectory(process.argv)));
  if (!transformed) {
    return { '@playwright/test': { ...compile, babelPlugins: [...(compile?.babelPlugins ?? []), [CADENCE_PLUGIN]] } };
  }
  // The variable holds one plugin, so a value of the project's own is refused rather than lost.
  const own = process.env['PW_TEST_SOURCE_TRANSFORM'];
  if (own !== undefined && own !== CADENCE_PLUGIN) {
    throw new Error(
      `variance-authority: refusing PW_TEST_SOURCE_TRANSFORM=${own}: Playwright takes one source transform and the cadence cut needs it; ` +
        'unset it, or pass cadence: false to keep it and record no spec lines',
    );
  }
  process.env['PW_TEST_SOURCE_TRANSFORM'] = CADENCE_PLUGIN;
  // The whole disk, because the plugin decides for itself what it cuts.
  process.env['PW_TEST_SOURCE_TRANSFORM_SCOPE'] = parse(process.cwd()).root;
  return {};
}

/**
 * Take back the pair `cutSpecs` set, when a later configuration in the same
 * process turns cadence off: the environment outlives the configuration that
 * wrote it. A value of the project's own stays, and so does what a worker
 * inherited, which is the main process's choice and what `cutSpecs` reads there.
 */
function uncutSpecs(): void {
  if (process.env['TEST_WORKER_INDEX'] !== undefined) return;
  if (process.env['PW_TEST_SOURCE_TRANSFORM'] !== CADENCE_PLUGIN) return;
  delete process.env['PW_TEST_SOURCE_TRANSFORM'];
  delete process.env['PW_TEST_SOURCE_TRANSFORM_SCOPE'];
}

/**
 * Throw when this run asks for a shard nothing would place by whole files: a
 * Playwright with no `preprocess`, which the configuration's directory
 * resolves, or a `--reporter` that leaves the selection reporter out.
 */
function refuseShard(configured: PlaywrightShard | null | undefined): void {
  const argv = process.argv;
  const asked = shardArgument(argv);
  const shard = asked === undefined ? configured ?? undefined : { current: asked.index, total: asked.count };
  if (shard === undefined) return;
  const old = shardRefusal(installedPlaywright(configDirectory(argv)), shard);
  if (old !== undefined) throw new Error(old);
  const reporters = reporterArgument(argv);
  if (reporters === undefined || reporters.some(isSelectionReporter)) return;
  throw new Error(
    `variance-authority: refusing shard ${shard.current}/${shard.total}: --reporter ${reporters.join(',')} replaces the configuration's reporters, ` +
      `so ${SELECTION_REPORTER}, which places the shard by whole files, would not run; name it in --reporter too`,
  );
}

/**
 * The directory of the configuration Playwright loads: `-c`/`--config`
 * resolved from the cwd, a file's directory or the directory named, and the
 * cwd when neither is given — where Playwright looks for one.
 */
function configDirectory(argv: readonly string[]): string {
  let named: string | undefined;
  for (const [at, argument] of argv.entries()) {
    if (argument === '-c' || argument === '--config') named = argv[at + 1];
    else if (argument.startsWith('--config=')) named = argument.slice('--config='.length);
  }
  if (named === undefined) return process.cwd();
  const at = resolve(process.cwd(), named);
  return existsSync(at) && statSync(at).isDirectory() ? at : dirname(at);
}

/**
 * Whether a `--reporter` name is the selection reporter, resolved as
 * Playwright resolves a command line's reporter: a path that exists from the
 * cwd, else a module from the cwd.
 */
function isSelectionReporter(name: string): boolean {
  if (name === SELECTION_REPORTER) return true;
  const own = realpathSync(createRequire(import.meta.url).resolve(SELECTION_REPORTER));
  const local = resolve(process.cwd(), name);
  try {
    const at = existsSync(local) ? local : createRequire(resolve(process.cwd(), 'package.json')).resolve(name);
    return realpathSync(at) === own;
  } catch {
    return false;
  }
}
