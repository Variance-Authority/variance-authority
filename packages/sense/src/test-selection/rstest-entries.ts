/**
 * When an Rstest run's `preconditions` start to count.
 *
 * Rstest counts a run's test files for no reporter and no plugin, but it makes a
 * compiler before it announces a run only for a test file to build, or for a
 * watch session, which builds with none. So a compiler says the run takes part,
 * and what Rspack is handed says which project does. A run that made none and
 * still finished files is a merge of reports, or ran only a project this seam
 * cannot reach. Nothing could refuse before those tests, so an entry they rest
 * on is refused at their end, ahead of a record that would hold them without it.
 */

// compass: variance-authority.reach

import { append } from '@variance-authority/core/append';
import { governingPreconditions } from './governing-config.js';
import { refuseUnreadable } from './precondition-entries.js';
import type { SelectionRun } from './selection-run.js';

const building = new WeakSet<SelectionRun>();
const projectOwners = new WeakMap<SelectionRun, Map<string, object>>();
const declared = new WeakMap<SelectionRun, { own: Set<string>; entries: readonly string[] }[]>();

/** An Rstest configuration under the name the runner reports for its files. */
export function projectKey(name: string): string {
  return `project:${name}`;
}

/** The inline project that Rstest exposed under a reporter name. */
export function projectOwner(run: SelectionRun, key: string | undefined): object | undefined {
  return key === undefined ? undefined : projectOwners.get(run)?.get(key);
}

/** Whether this run has a test file to build, as far as a plugin of the seam heard. */
export const isBuilding = (run: SelectionRun): boolean => building.has(run);

export const noteBuilding = (run: SelectionRun): void => { building.add(run); };

/** Keeps a configuration's entries for a run that builds nothing, as nothing joins them to `own` there. */
export function declareEntries(run: SelectionRun, own: Set<string>, entries: readonly string[]): void {
  append(declared, run, { own, entries });
}

/** Joins every configuration's entries, and refuses one that the tests finished under `configs` rest on and that cannot be read. */
export function joinEntries(run: SelectionRun, configs: readonly (readonly string[] | undefined)[]): void {
  for (const { own, entries } of declared.get(run) ?? []) for (const file of entries) own.add(file);
  refuseUnreadable([...new Set(configs.flatMap((of) => governingPreconditions(run, of)))]);
}

/**
 * Mark each inline project before Rstest splits its environments. The same
 * plugin instance then sees the reporter names of that project's partitions.
 */
export function buildingPlugin(run: SelectionRun) {
  const owner = {};
  return {
    name: 'variance-authority:test-selection-building',
    setup(api: {
      readonly onBeforeCreateCompiler: (handler: () => void) => void;
      readonly useExposed?: (id: string) => { readonly getRstestConfig: () => { readonly name?: string } } | undefined;
    }): void {
      api.onBeforeCreateCompiler(() => noteBuilding(run));
      const name = api.useExposed?.('rstest')?.getRstestConfig().name;
      if (name === undefined) return;
      let names = projectOwners.get(run);
      if (names === undefined) projectOwners.set(run, (names = new Map()));
      names.set(projectKey(name), owner);
    },
  };
}

/**
 * Whether what Rstest hands Rspack to build holds a file that `loaded` does not
 * name, which is a test file: its entries are that and a project's setup. A
 * watching run's entry is a function, read at each build, and may yet hold one.
 * A setup file that is a package is named differently and reads as a test file,
 * and so does what is not a path: neither says the entries hold no test file.
 */
export function buildsTestFile(entry: unknown, loaded: ReadonlySet<string>): boolean {
  if (typeof entry === 'function') return true;
  const named = new Set([...loaded].map(forwardSlashed));
  const points = typeof entry === 'string' || Array.isArray(entry) ? [entry] : Object.values(entry ?? {});
  return points.flatMap(entryFiles).some((file) => typeof file !== 'string' || !named.has(forwardSlashed(file)));
}

/** What one entry point of Rspack's names: a path, a list of them, or a description whose `import` is either. */
function entryFiles(point: unknown): readonly unknown[] {
  const files = typeof point === 'object' && point !== null && 'import' in point ? point.import : point;
  return Array.isArray(files) ? files : [files];
}

/** Rspack spells a Windows path with forward slashes, and `resolve` with backslashes. */
function forwardSlashed(file: string): string {
  return file.replaceAll('\\', '/');
}
