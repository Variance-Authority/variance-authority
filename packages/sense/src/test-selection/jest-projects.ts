/**
 * What the Jest reporter does about a test file several projects ran: read each
 * journal with the project that wrote it, match each project's result to its
 * own, and fold the per-project rows of one path into the one row the record
 * keys by path.
 */

import journalNames from './jest-journal-name.cjs';
import { readNamed } from './instrumented-modules.js';
import type { RunJournal } from './run-crossings.js';
import { summedPhases } from './reported-time.js';
import type { CoverageTest } from './coverage.js';

/** A run directory's journals, as `readWritten` orders them, and the project whose sandbox wrote each. */
export interface ProjectJournals {
  readonly journals: readonly Buffer[];
  /** By journal: its project, absent for one without a name. */
  readonly projects: readonly (string | undefined)[];
}

/** Every journal in a run directory, each with its project. */
export async function readProjectJournals(directory: string): Promise<ProjectJournals> {
  const named = await readNamed(directory);
  return {
    journals: named.map(({ bytes }) => bytes),
    projects: named.map(({ name }) => journalNames.projectOfJournal(name)),
  };
}

/**
 * The name a Jest `displayName` gives a project, a string or `{ name, color }`;
 * absent when it has none, which is the name a case of it carries. Read of the
 * configuration by `withTestSelection` and of each file's result here.
 */
export function projectNamed(displayName: unknown): string | undefined {
  const name = typeof displayName === 'object' && displayName !== null
    ? (displayName as { name?: unknown }).name
    : displayName;
  return typeof name === 'string' && name !== '' ? name : undefined;
}

/** Of `journals`, those the project that ran a result wrote; none when that project wrote none. */
export function journalsOf(
  journals: readonly RunJournal[],
  projects: ProjectJournals['projects'],
  project: string | undefined,
): readonly RunJournal[] {
  return journals.filter((journal) => projects[journal.index] === project);
}

/**
 * One row per test file, however many projects ran it, as `oneRowPerFile` folds
 * Vitest's: the record's unit is a path, so a file is whole only where every
 * project that ran it was, its preconditions are each project's, and its cost is
 * the sum, unknown when any project did not say, phase by phase as a whole.
 */
export function oneTestPerFile(tests: readonly CoverageTest[]): CoverageTest[] {
  const byFile = new Map<string, CoverageTest>();
  for (const test of tests) {
    const seen = byFile.get(test.file);
    if (seen === undefined) {
      byFile.set(test.file, test);
      continue;
    }
    const preconditions = new Map(seen.preconditions.map((precondition) => [precondition.name, precondition]));
    for (const precondition of test.preconditions) {
      if (!preconditions.has(precondition.name)) preconditions.set(precondition.name, precondition);
    }
    const duration = seen.duration === undefined || test.duration === undefined ? undefined : seen.duration + test.duration;
    byFile.set(test.file, {
      file: test.file,
      complete: seen.complete && test.complete,
      preconditions: [...preconditions.values()],
      ...(duration === undefined ? {} : { duration }),
      ...summedPhases(seen.phases, test.phases),
    });
  }
  return [...byFile.values()];
}
