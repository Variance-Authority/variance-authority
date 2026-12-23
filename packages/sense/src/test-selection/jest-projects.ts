/**
 * What the Jest reporter does about a test file several projects ran: read each
 * journal with the project that wrote it, match each project's result to its
 * own, and fold the per-project rows of one path into the one row the record
 * keys by path.
 */

import { createRequire } from 'node:module';
import journalNames from './jest-journal-name.cjs';
import { readNamed } from './instrumented-modules.js';
import type { RunJournal } from './run-crossings.js';
import { summedPhases } from './reported-time.js';
import type { CoverageTest } from './coverage.js';
import type { JestConfig } from './jest.js';
import { jestDependency } from './jest-dependency.js';
import type { ConfiguredProject } from './left-out.js';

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

/** What a resolved configuration decides a project's test files by. */
const DECIDING = ['rootDir', 'roots', 'testMatch', 'testRegex', 'testPathIgnorePatterns'] as const;

/** The options Jest decides a project's test files by, as `SearchSource` reads them once resolved, and the two it resolves them with. */
const MATCHING = ['preset', ...DECIDING] as const;

/** A project of the configuration as the reporter is handed it: what it wrote, for its own Jest to resolve. */
export interface JestProject {
  /** Empty for a project without a name. */
  readonly name: string;
  readonly options: Readonly<Record<string, unknown>>;
}

/** The part of a project's configuration that says which test files are its own. Its `rootDir` is absolute. */
export function describedProject(config: JestConfig): JestProject {
  return {
    name: projectNamed(config['displayName']) ?? '',
    options: Object.fromEntries(MATCHING.filter((option) => config[option] !== undefined).map((option) => [option, config[option]])),
  };
}

/** A project's configuration as Jest resolved it, as far as this module reads it. */
export type ResolvedProject = Readonly<Partial<Record<(typeof DECIDING)[number] | 'displayName', unknown>>>;

/** What the Jest installed at a project is asked for: a resolved configuration, and whether it takes a file. */
interface InstalledJest {
  readonly normalize: (options: object, argv: object, configPath: null, projectIndex: number, isProjectOptions: true) => Promise<{ readonly options: ResolvedProject }>;
  readonly SearchSource: new (context: { readonly config: object }) => { readonly isTestFilePath: (path: string) => boolean };
}

/**
 * The projects as the record's rule asks after them, each answered by the Jest
 * that runs from `rootDir`: its defaults, presets and patterns are its own. A
 * project it does not resolve is said to take every file, which can only leave
 * a file selected longer.
 *
 * The command line speaks over every project's configuration, and only the
 * projects that ran show it: `ran` is each of those as the run resolved it.
 * Where one matches files by something else than its configuration says, the
 * configuration does not say what a left-out project takes either, and every
 * project is said to take every file.
 */
export async function configuredProjects(rootDir: string, projects: readonly JestProject[], ran: Iterable<ResolvedProject>): Promise<readonly ConfiguredProject[]> {
  if (projects.length === 0) return [];
  let jest: InstalledJest;
  try {
    // No import names them: they are the copies the project's Jest resolves.
    const installed = (name: string): unknown => createRequire(import.meta.url)(jestDependency(rootDir, name));
    jest = { ...(installed('jest-config') as InstalledJest), SearchSource: (installed('@jest/core') as InstalledJest).SearchSource };
  } catch {
    return projects.map(({ name }) => ({ name, takes: () => true }));
  }
  const resolved = await Promise.all(projects.map(async ({ name, options }) => {
    try {
      const config = (await jest.normalize(options, {}, null, Infinity, true)).options;
      return { name, config, source: new jest.SearchSource({ config }) };
    } catch {
      return { name };
    }
  }));
  const decided = (config: ResolvedProject): string => JSON.stringify(DECIDING.map((option) => config[option]));
  const overridden = [...ran].some((config) => {
    const own = resolved.filter(({ name }) => name === (projectNamed(config.displayName) ?? ''));
    return own.length > 0 && !own.some((written) => written.config !== undefined && decided(written.config) === decided(config));
  });
  return resolved.map(({ name, source }) => ({
    name,
    takes: (file: string) => overridden || source === undefined || source.isTestFilePath(file),
  }));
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
