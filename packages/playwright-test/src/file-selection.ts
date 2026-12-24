/**
 * Dropping the files a selection skips, where Playwright decides which files a
 * project has.
 *
 * Playwright publishes no filter hook. It asks each project's `testIgnore`
 * about every file under `testDir` before it loads one and before it places a
 * shard, so a pattern there is the drop point: a `RegExp` whose `test` looks
 * the file up in the skip set costs one lookup a file. Its source, `(?!)`,
 * matches nothing, so a copy Playwright serializes by its source — the UI's
 * test server, a blob report — drops nothing.
 *
 * The configuration is evaluated synchronously and the selection is read
 * asynchronously, so the read waits for a `globalSetup` this adds ahead of the
 * project's own: Playwright runs every global setup in the process that
 * evaluated the configuration, and collects files after the last one returns.
 * A read that throws fails the global setup, and so the run.
 */

// compass: variance-authority.reach

import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FullProject, Suite } from '@playwright/test/reporter';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { kept, placed, selectedLines, type SuiteSelection } from '@variance-authority/sense/suites';
import { playwrightMatchers } from './playwright-answers.js';
import { fileOf, fileOwner } from './test-coordinate.js';
import { namedByOthers } from './whole-file-shard.js';

/** The `globalSetup` that reads the selection, by the path Playwright loads it from. */
export const SELECTION_SETUP = fileURLToPath(new URL('./selection-setup.js', import.meta.url));

/** The run's selection, shared by the configuration, its global setup and the reporter. */
export interface FileSelection {
  /** The checkout the selection names its files in. */
  readonly root: string;
  /** Read it, for a run Playwright resolved to one shard or to the whole suite. */
  readonly read: (sharded: boolean) => Promise<SuiteSelection>;
  /** Set when the global setup has read it. */
  selection?: SuiteSelection;
  /** The files the selection kept from running, as it names them: what `testIgnore` dropped and what the reporter excluded. */
  readonly dropped: Set<string>;
  /** The files `testIgnore` let through, by absolute path: specs and the helpers beside them alike. */
  readonly passed: Set<string>;
  /** Whether the reporter has said what was selected. */
  told: boolean;
}

// On `globalThis`, because Playwright loads the configuration, the global setup
// and the reporter through its own transpiler, and each may get its own copy of
// this module.
const SELECTION = Symbol.for('variance-authority:playwright-selection');

/** The selection this process reads, once a configuration has asked for one. */
export function fileSelection(): FileSelection | undefined {
  return (globalThis as { [SELECTION]?: FileSelection })[SELECTION];
}

/** Ask for a selection in this process, read by the global setup. */
export function selectFiles(root: string, read: (sharded: boolean) => Promise<SuiteSelection>): void {
  (globalThis as { [SELECTION]?: FileSelection })[SELECTION] = { root, read, dropped: new Set(), passed: new Set(), told: false };
}

/** The pattern `testIgnore` takes to drop what the selection skips. */
export class SkippedFiles extends RegExp {
  constructor() {
    super('(?!)', 'u');
  }

  override test(file: string): boolean {
    const asked = fileSelection();
    // Before the global setup has read it — `--list` runs none — nothing is dropped.
    if (asked?.selection === undefined) return false;
    const name = fileOwner(asked.root, resolve(file));
    // `kept` decides, as it does for every other seam: a skipped file, or one outside `only`, is dropped.
    if (kept(asked.selection, [name]).length === 1) {
      asked.passed.add(file);
      return false;
    }
    return this.skips(asked, name);
  }

  protected skips(asked: FileSelection, name: string): boolean {
    asked.dropped.add(name);
    return true;
  }
}

/**
 * The same pattern for a setup or teardown project: it notes the files the
 * selection kept and drops none, because a kept test may depend on the others.
 * The reporter excludes the project when none does (`idleProjects`).
 */
export class SetupFiles extends SkippedFiles {
  protected override skips(): boolean {
    return false;
  }
}

/**
 * The projects of `suite` the selection leaves nothing to run for. A project with a kept file runs, with all it needs; so does
 * a setup project no other project names here, when one it needs has a kept file.
 */
export function idleProjects(asked: FileSelection, suite: Suite): ReadonlySet<Suite> {
  const { selection } = asked;
  if (selection === undefined) return new Set();
  const named = new Map(suite.suites.map((project) => [project.title, project]));
  const dependencies = namedByOthers(suite.suites.flatMap((project) => project.project() ?? []));
  const filesOf = (project: Suite) => project.suites.filter(({ type }) => type === 'file').map((file) => fileOf(asked.root, file));
  const idle = new Set(suite.suites);
  for (const project of suite.suites) {
    if (dependencies.has(project.title)) continue;
    // A set's walk reaches what is added to it on the way.
    const needed = new Set([project]);
    for (const one of needed) {
      for (const name of namedByOthers([one.project() ?? {}])) if (named.has(name)) needed.add(named.get(name)!);
    }
    if (kept(selection, [...needed].flatMap(filesOf)).length > 0) for (const one of needed) idle.delete(one);
  }
  return idle;
}

/** What the run says of its selection when it runs `running`: setup files run for others are named apart, not counted. */
export function selectionLines(asked: FileSelection, running: readonly string[]): readonly string[] {
  if (asked.selection === undefined) return [];
  const runs = new Set(kept(asked.selection, running));
  const setup = running.filter((file) => !runs.has(file));
  const counted = [...running, ...asked.dropped].filter((file) => !setup.includes(file));
  return [
    ...selectedLines(asked.selection, counted),
    ...(setup.length === 0 ? [] : [`  not selected, but left for Playwright to run as setup or teardown: ${[...setup].sort(codeUnitOrder).join(', ')}`]),
  ];
}

/**
 * The spec files the selection kept, as it names them: what `testIgnore` let
 * through and a project's `testMatch` takes, matched as Playwright matches it.
 */
export function keptFiles(asked: FileSelection, testMatches: readonly unknown[]): readonly string[] {
  const matchers = testMatches.map(playwrightMatchers().files);
  return [...asked.passed].filter((file) => matchers.some((matches) => matches(file))).map((file) => fileOwner(asked.root, resolve(file)));
}

/**
 * The spec files this pass dropped that another pass of the shard runs, as the
 * selection names them, when the run named its passes. A setup or teardown
 * project's files are not among them: they run in every shard and none places them.
 */
export function otherPasses(asked: FileSelection, projects: readonly FullProject[]): readonly string[] {
  if (asked.selection?.placing === undefined) return [];
  const every = namedByOthers(projects);
  const collects = projects.filter(({ name }) => !every.has(name)).map(collectedBy);
  return placed(asked.selection, [...asked.dropped]).filter((name) => collects.some((takes) => takes(resolve(asked.root, name))));
}

/** Whether Playwright would collect a file for `project` had the selection not dropped it: its folder, its own ignores, its match. */
function collectedBy({ testDir, testIgnore, testMatch }: FullProject): (file: string) => boolean {
  const { files } = playwrightMatchers();
  // By source: the configuration may hold another copy of this module's class.
  const skips = new SkippedFiles().source;
  const ignores = files([testIgnore].flat().filter((pattern) => typeof pattern === 'string' || pattern.source !== skips));
  const matches = files(testMatch);
  return (file) => file.startsWith(resolve(testDir) + sep) && !ignores(file) && matches(file);
}
