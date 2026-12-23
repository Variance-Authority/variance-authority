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
// `package.json` is not known here, nor a browser instance without a `name` of
// its own. The record's cases still name it; a file held without any case does
// not, and lands whole.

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
    readonly browser?: {
      readonly enabled?: boolean | undefined;
      readonly instances?: readonly { readonly name?: string | undefined; readonly include?: readonly string[] | undefined }[] | undefined;
    } | undefined;
  } | undefined;
}

/** Where Vitest holds the projects a run was told to take. */
export interface FilteredRun {
  /** What `--project` named; watch mode's `w` names it among the command line's options in Vitest 5. */
  readonly config?: { readonly project?: ProjectFilter; readonly cliOptions?: { readonly project?: ProjectFilter } };
  /** Where watch mode's `w` names it in Vitest 4. */
  readonly configOverride?: { readonly project?: ProjectFilter };
}

type ProjectFilter = string | readonly string[] | undefined;

/** Whether a run is told which projects to take. */
export function filtersProjects({ config, configOverride }: FilteredRun): boolean {
  return [config?.project, config?.cliOptions?.project, configOverride?.project].some((project) => project !== undefined && project.length > 0);
}

/**
 * Which files `config` runs as tests, read under its own root, or `configRoot`
 * where it names none: what `include` takes, and what `includeSource` takes and
 * holds tests of its own, less what `exclude` does. Vitest answers this only for
 * a project it made, which one `--project` left out never is.
 */
export function vitestTestFiles({ root, test }: ProjectConfig, configRoot: string, include = test?.include): (file: string) => boolean {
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

/** The projects `config` runs as: one, or one for each browser. One without a name has an empty one. */
export function vitestProjects(config: ProjectConfig, configRoot: string): readonly ConfiguredProject[] {
  const { test } = config;
  const project = (name: string, include?: readonly string[]): ConfiguredProject => ({ name, takes: vitestTestFiles(config, configRoot, include) });
  // A page's files run under its browser's name and never under the project's own.
  if (test?.browser?.enabled === true) {
    return (test.browser.instances ?? []).flatMap(({ name, include }) => (name === undefined ? [] : [project(name, include)]));
  }
  const name = typeof test?.name === 'object' && test.name !== null ? (test.name as { label?: unknown }).label : test?.name;
  if (typeof name === 'string' && name !== '') return [project(name)];
  // An unnamed configuration that lists projects describes the run and runs no file.
  const describes = test?.projects !== undefined || test?.workspace !== undefined;
  return describes ? [] : [project('')];
}
