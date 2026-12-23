/**
 * The projects a Vitest configuration describes, those `--project` left out
 * included: what each is named, and which files its own patterns take.
 *
 * Vitest drops a left-out project before a reporter could hear of it, so the
 * seam in that project's configuration says so. Vitest names a project after
 * its plugins ran, so this is read when the run ends.
 */

// TODO: Vitest 3 and 4 drop a left-out project before its configuration is
// resolved, so one they would have named after its directory or its
// `package.json` is not known here, nor its browsers without a `name` of their
// own. The record's cases still name it; a file held without any case, which is
// every file that ran in a page, does not, and lands whole.

import { readFileSync } from 'node:fs';
import { fileOrNone } from './instrumented-modules.js';
import type { ConfiguredProject } from './left-out.js';
import { testFilesAt } from './test-files.js';

/** What a Vite configuration says of its project, as written or as Vitest resolved it. */
export interface ProjectConfig {
  readonly root?: string | undefined;
  readonly test?: {
    readonly name?: unknown;
    readonly projects?: unknown;
    /** Vitest 2's name for `projects`. */
    readonly workspace?: unknown;
    readonly root?: string | undefined;
    readonly dir?: string | undefined;
    readonly include?: readonly string[] | undefined;
    readonly includeSource?: readonly string[] | undefined;
    readonly exclude?: readonly string[] | undefined;
    readonly typecheck?: { readonly enabled?: boolean | undefined; readonly only?: boolean | undefined } | undefined;
    readonly browser?: {
      readonly enabled?: boolean | undefined;
      readonly instances?: readonly BrowserInstance[] | undefined;
    } | undefined;
  } | undefined;
}

interface BrowserInstance {
  readonly browser?: string | undefined;
  readonly name?: string | undefined;
  readonly include?: readonly string[] | undefined;
}

/** Where Vitest holds what a run was told of the projects to take. */
export interface FilteredRun {
  /** What `--project` named, and the command line's options in Vitest 5, where watch mode's `w` names projects too. */
  readonly config?: { readonly project?: ProjectFilter; readonly cliOptions?: CommandLine };
  /** The command line's options in Vitest 4. */
  readonly _cliOptions?: CommandLine;
  /** Where watch mode's `w` names projects in Vitest 4. */
  readonly configOverride?: { readonly project?: ProjectFilter };
}

type ProjectFilter = string | readonly string[] | undefined;

interface CommandLine {
  readonly project?: ProjectFilter;
  /** `--browser=<name>` takes one browser's projects. */
  readonly browser?: { readonly name?: string | undefined } | undefined;
}

/** Whether a run is told which projects to take. */
export function filtersProjects({ config, _cliOptions, configOverride }: FilteredRun): boolean {
  const commandLines = [config?.cliOptions, _cliOptions];
  return [config, configOverride, ...commandLines].some((told) => told?.project !== undefined && told.project.length > 0)
    || commandLines.some((told) => told?.browser?.name !== undefined);
}

/**
 * Which files `config` runs as tests, read under its own root, or `configRoot`
 * where it names none: what `include` takes, and what `includeSource` takes and
 * holds tests of its own, less what `exclude` does, and none where it only checks
 * types. Vitest answers this only for
 * a project it made, which one `--project` left out never is.
 */
export function vitestTestFiles({ root, test }: ProjectConfig, configRoot: string, include = test?.include): (file: string) => boolean {
  if (test?.typecheck?.enabled === true && test.typecheck.only === true) return () => false;
  const matching = (globs?: readonly string[]) => testFilesAt(test?.root ?? root ?? configRoot, test?.dir, globs);
  const takes = matching(include);
  const inSource = matching(test?.includeSource ?? []);
  const excluded = matching(test?.exclude ?? []);
  return (file) => !excluded(file) && (takes(file) || (inSource(file) && holdsTests(file)));
}

/** Whether a source holds tests of its own, by the text Vitest looks for. */
function holdsTests(file: string): boolean {
  return fileOrNone(file, (at) => readFileSync(at, 'utf8'))?.includes('import.meta.vitest') === true;
}

/** The projects `config` runs as: one, or one for each of `instances`. One without a name has an empty one. */
export function vitestProjects(config: ProjectConfig, configRoot: string, instances = config.test?.browser?.instances): readonly ConfiguredProject[] {
  const { test } = config;
  const own = ownName(config);
  // An unnamed configuration that lists projects describes the run and runs no file.
  if (own === '' && (test?.projects !== undefined || test?.workspace !== undefined)) return [];
  const project = (name: string, include?: readonly string[]): ConfiguredProject => ({ name, takes: vitestTestFiles(config, configRoot, include) });
  if (test?.browser?.enabled !== true) return [project(own)];
  // A page's files run under its browser's name and never under the project's
  // own. Where it has none, the name is the one Vitest gives it.
  return (instances ?? []).map(({ name, browser, include }) => project(name ?? (own === '' ? browser ?? '' : `${own} (${browser})`), include));
}

/**
 * The projects `config` names as written, before Vitest resolved it. One
 * without a name is left to the resolved configuration, as is a browser that
 * would be named after it: Vitest may name it after its directory.
 */
export function writtenProjects(config: ProjectConfig, configRoot: string): readonly ConfiguredProject[] {
  const instances = config.test?.browser?.instances;
  const named = ownName(config) === '' ? instances?.filter(({ name }) => name !== undefined) : instances;
  return vitestProjects(config, configRoot, named).filter(({ name }) => name !== '');
}

/**
 * The projects of a configuration Vitest is resolving, to be read once it has
 * named them: with the browsers it has now, since `--browser` takes the others
 * out before Vitest names them.
 */
export function resolvedProjects(config: ProjectConfig, configRoot: string): () => readonly ConfiguredProject[] {
  const instances = config.test?.browser?.instances;
  return () => vitestProjects(config, configRoot, instances);
}

function ownName({ test }: ProjectConfig): string {
  const name = typeof test?.name === 'object' && test.name !== null ? (test.name as { label?: unknown }).label : test?.name;
  return typeof name === 'string' ? name : '';
}
