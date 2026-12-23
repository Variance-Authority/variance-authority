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

/** The projects of a run, the last to describe one deciding what it takes: Vitest's resolved configuration, after the one written. */
export function describedProjects(described: readonly (() => readonly ConfiguredProject[])[]): readonly ConfiguredProject[] {
  return [...new Map(described.flatMap((projects) => projects()).map((project) => [project.name, project])).values()];
}

/**
 * The projects `config` runs as: one, or one for each browser. `named` says
 * Vitest has named it, so no name is a project without one; before that, none
 * is a name still to be derived, and no project is given.
 */
export function vitestProjects(config: ProjectConfig, configRoot: string, named: boolean): readonly ConfiguredProject[] {
  const { test } = config;
  const root = test?.root ?? config.root ?? configRoot;
  const project = (name: string, include = test?.include): ConfiguredProject => {
    const takes = testFilesAt(root, test?.dir, include);
    const inSource = testFilesAt(root, test?.dir, test?.includeSource ?? []);
    const excluded = testFilesAt(root, test?.dir, test?.exclude ?? []);
    return { name, takes: (file) => (takes(file) || inSource(file)) && !excluded(file) };
  };
  // A page's files run under its browser's name and never under the project's own.
  if (test?.browser?.enabled === true) {
    return (test.browser.instances ?? []).flatMap(({ name, include }) => (name === undefined ? [] : [project(name, include)]));
  }
  const name = typeof test?.name === 'object' && test.name !== null ? (test.name as { label?: unknown }).label : test?.name;
  if (typeof name === 'string' && name !== '') return [project(name)];
  // An unnamed configuration that lists projects describes the run and runs no file.
  const describes = test?.projects !== undefined || test?.workspace !== undefined;
  return named && !describes ? [project('')] : [];
}
