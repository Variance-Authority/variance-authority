// compass: variance-authority.reach.crossings
/**
 * Which projects would run a spec and did not, as `--project` leaves them out.
 *
 * Each project's tests are cases of their own, so a spec one of them ran whole
 * is not whole while the record holds the others'. Playwright drops a project
 * before it collects, and only the configuration still says it has the spec.
 */

import type { FullProject } from '@playwright/test/reporter';
import { sep } from 'node:path';
import { playwrightMatchers } from './file-selection.js';
import { takes } from './reached.js';

/** Where a spec ran: its absolute path, the projects by name, and its tests' titles (`grepTitle`) where the whole run was seen. */
export interface Ran {
  readonly file: string;
  readonly projects: ReadonlySet<string>;
  readonly titles?: readonly (string | undefined)[];
}

/**
 * The configured projects each owner's file was not run in, for an owner that
 * has any. A project whose own `grep` takes none of a file's tests is not
 * missing from it; where they were not seen, it may take one.
 */
export function leftOut(
  configured: readonly FullProject[],
  ran: ReadonlyMap<string, Ran>,
): ReadonlyMap<string, readonly string[]> {
  // One project has no other to leave out, and asks Playwright for no matcher.
  if (configured.length < 2) return new Map();
  const { files: matcher } = playwrightMatchers();
  const projects = configured.map((project) => ({ project, matches: matcher(project.testMatch), ignores: matcher(project.testIgnore) }));
  return new Map(
    [...ran].flatMap(([owner, { file, projects: here, titles }]) => {
      const missing = projects.filter(({ project, matches, ignores }) =>
        !here.has(project.name) &&
        titles?.some((title) => takes(project, title)) !== false &&
        file.startsWith(project.testDir.endsWith(sep) ? project.testDir : `${project.testDir}${sep}`) &&
        matches(file) && !ignores(file));
      return missing.length === 0 ? [] : [[owner, missing.map(({ project }) => project.name)] as const];
    }),
  );
}
