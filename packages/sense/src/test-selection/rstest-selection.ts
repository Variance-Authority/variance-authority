// compass: variance-authority.reach

/**
 * The selection an Rstest run reads, applied inside the process: the files it
 * skips join the project's `exclude`, so Rstest never plans them, and no path
 * crosses the command line.
 *
 * Rstest hands its Rsbuild plugins `modifyRstestConfig`, whose callbacks it
 * awaits and then plans the project's entries again. The selection is read
 * there, once the command line is merged in, and against the files the
 * project's own `include` and `exclude` find. Rstest applies the files named on
 * its command line after this callback, so `M` counts the project's files, and
 * a run whose named files the selection all skipped passes, as under Jest.
 */

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { posix, win32 } from 'node:path';
import { glob, isDynamicPattern } from 'tinyglobby';
import { kept, selectedLines, type SuiteSelection } from './suite-selection.js';
import { askedSelection, refuseUnhandedShard } from './selection-environment.js';
import { shardArgument } from './shard-placement.js';
import { projectPath } from './instrumented-modules.js';
import { excluded } from './rstest-exclude.js';

/** Where the plugins read the command line and the environment, and say why they do not select. */
interface SelectingContext {
  readonly argv?: readonly string[];
  readonly env?: NodeJS.ProcessEnv;
  readonly say?: (line: string) => void;
  /** Told when a shard or the selection leaves files of the suite out of the run, so the record says it holds part of it. */
  readonly leftFilesOut?: () => void;
}

/** One read per run: each project of a `projects` configuration asks for the same selection. */
const reads = new Map<string, Promise<SuiteSelection>>();

/**
 * The plugins that apply the selection a run is handed, or else the one
 * `VARIANCE_AUTHORITY_SINCE` asks for: none when it asks for none, and every
 * file runs. Watch mode does not select: a file left out when Rstest first
 * plans would stay out for the session, whatever a later edit reaches.
 */
export function selectionPlugins(
  options: { readonly selection?: () => Promise<SuiteSelection>; readonly suite?: string },
  coverageFile: string,
  root: string,
  configRoot: string,
  context: SelectingContext = {},
) {
  const { argv = process.argv, env = process.env, say = (line: string) => process.stderr.write(`${line}\n`), leftFilesOut } = context;
  const sharded = shardArgument(argv) !== undefined;
  // Before any return below: a shard with no selection leaves the other shards' files out too.
  if (sharded) leftFilesOut?.();
  const request = { root, from: configRoot, sharded: () => sharded, ...(options.suite === undefined ? {} : { suite: options.suite }) };
  // Rstest shares one selection across project planning hooks, so no hook supplies the run’s full collection.
  const asked = askedSelection(options.selection, () => coverageFile, request, env);
  if (asked === undefined) return [];
  if (watching(argv)) {
    say('variance-authority: watch mode does not select');
    return [];
  }
  if (env['VARIANCE_AUTHORITY_GRAIN'] === 'case') throw caseGrain();
  if (sharded) refuseUnhandedShard(options.selection, env);
  const key = options.selection === undefined ? `${coverageFile}\0${root}\0${options.suite ?? ''}` : undefined;
  const selection = key === undefined ? asked : () => {
    let read = reads.get(key);
    if (read === undefined) reads.set(key, read = asked());
    return read;
  };
  return [selectingPlugin(selection, root, argv, leftFilesOut)];
}

/** `-w`, alone, with a value, or among other short flags, as in `-uw`. */
const watchFlag = /^-[a-zA-Z]*w[a-zA-Z]*(=|$)/;

/**
 * Whether Rstest was started to watch: its `watch` command, or `-w` on its
 * default one. Options may come before the command, and Rstest does not export
 * which take a value, so any `watch` reads as the command: the error leaves a
 * run unselected, never a watch session selected.
 */
function watching(argv: readonly string[]): boolean {
  const args = argv.slice(2);
  return args.some((arg) => arg === 'watch' || ((watchFlag.test(arg) || arg === '--watch' || arg.startsWith('--watch=')) && !arg.endsWith('=false')));
}

/**
 * Whether the command line narrows the run past the plugin: files it names, or
 * a shard. Rstest does not export which of its options take a value, so an
 * option's value given apart, as in `-c rstest.config.mjs`, reads as a name:
 * the error lets a run pass, never fails one.
 */
function narrowed(argv: readonly string[]): boolean {
  const args = argv.slice(2);
  return args.some((arg) => arg === '--shard' || arg.startsWith('--shard=') || (!arg.startsWith('-') && arg !== 'run' && arg !== 'list'));
}

/**
 * What a configuration listing projects adds when a selection is asked for:
 * Rstest reads `passWithNoTests` there, not on a project, so a run every
 * project's selection emptied runs nothing and passes, as Jest's wrap does.
 */
export function rootSelection(
  options: { readonly selection?: () => Promise<SuiteSelection>; readonly suite?: string },
  coverageFile: string,
  root: string,
  configRoot: string,
  context: SelectingContext = {},
): { passWithNoTests?: true } {
  return selectionPlugins(options, coverageFile, root, configRoot, { ...context, say: () => {} }).length === 0
    ? {}
    : { passWithNoTests: true };
}

/** The part of a project's configuration, as `modifyRstestConfig` hands it, that the selection reads and extends. */
interface PlannedConfig {
  readonly root: string;
  include: string[];
  readonly includeSource?: readonly string[];
  exclude: { patterns: string[] };
  passWithNoTests?: boolean;
}

/** The part of Rsbuild's plugin API this plugin reads. */
interface SelectingApi {
  readonly useExposed: (id: string) => {
    readonly modifyRstestConfig?: (callback: (config: PlannedConfig) => Promise<void>) => void;
  } | undefined;
}

/**
 * The plugin that leaves out of a project the files `selection` skips, and
 * says what it kept. A project it keeps no file of runs nothing and passes, and
 * so does one whose files `argv` narrows to it may all have skipped; one that
 * has no file to keep fails, as Rstest fails it, and so does a kept file that
 * holds no test.
 *
 * `root` is the checkout the selection names files against. A selection that
 * names cases is refused: a kept file runs whole here, and a run that asked
 * for less would read as having had it. `leftFilesOut` is told when a project
 * skips a file.
 */
export function selectingPlugin(selection: () => Promise<SuiteSelection>, root: string, argv: readonly string[], leftFilesOut?: () => void) {
  return {
    name: 'variance-authority:selection',
    setup(api: SelectingApi): void {
      api.useExposed('rstest')?.modifyRstestConfig?.(async (config) => {
        const asked = await selection();
        if (asked.cases !== undefined && asked.cases.size > 0) throw caseGrain();
        const found = await projectFiles(config);
        const name = (file: string): string => projectPath(root, file);
        const runs = new Set(kept(asked, found, name));
        for (const line of selectedLines(asked, found.map(name))) console.error(line);
        const skipped = found.filter((file) => !runs.has(file));
        if (skipped.length > 0) leftFilesOut?.();
        config.exclude.patterns.push(...excluded(config.root, skipped));
        // Rstest plans a literal `include` that names no file on disk whatever `exclude` says.
        const gone = new Set(skipped);
        config.include = config.include.filter((pattern) => isDynamicPattern(pattern) || !gone.has(literal(config.root, pattern)));
        // Rstest reads the flag for a file with no test too, so it is set only where the selection may leave nothing to run.
        if (found.length > 0 && (runs.size === 0 || (skipped.length > 0 && narrowed(argv)))) config.passWithNoTests = true;
      });
    },
  };
}

function caseGrain(): Error {
  return new Error(
    'variance-authority: VARIANCE_AUTHORITY_GRAIN=case is not kept under Rstest, which runs every kept file whole; ' +
      'unset it to leave out whole files.',
  );
}

/**
 * The test files Rstest plans for a project, found as its own planning finds
 * them: its `include` globbed under its root with its `exclude` ignored, a
 * literal `include` that names no file on disk kept as given, and the files its
 * `includeSource` finds that hold `import.meta.rstest`. Rstest has replaced
 * `<rootDir>` in them by the time the callback runs.
 */
async function projectFiles(config: PlannedConfig): Promise<string[]> {
  const { include, includeSource = [] } = config;
  const options = { cwd: config.root, absolute: true, ignore: config.exclude.patterns, dot: true, expandDirectories: false };
  const [globbed, sources] = await Promise.all([
    glob(include, options),
    includeSource.length === 0 ? [] : glob(includeSource, options),
  ]);
  const literals = include.filter((pattern) => !isDynamicPattern(pattern)).map((pattern) => literal(config.root, pattern));
  const inSource = await Promise.all(
    sources.map(async (file) => ((await readFile(file, 'utf8').catch(() => '')).includes('import.meta.rstest') ? [file] : [])),
  );
  // Rstest's planning names files with forward slashes on every platform, as the glob does.
  return [...new Set([...globbed, ...literals.filter((file) => !existsSync(file)), ...inSource.flat()])].sort();
}

/**
 * The file a literal `include` names, with forward slashes, as Rstest resolves
 * it: a root with a drive letter resolves as Windows does, whatever platform
 * reads it.
 */
function literal(root: string, pattern: string): string {
  const at = root.replaceAll('\\', '/');
  return (/^[A-Za-z]:\//.test(at) ? win32 : posix).resolve(at, pattern).replaceAll('\\', '/');
}
