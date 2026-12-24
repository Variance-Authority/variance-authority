/**
 * Where a Playwright run under `--shard k/n` is placed by whole files: the
 * reporter's `preprocess`.
 *
 * Playwright splits a shard by test groups, and under `fullyParallel` a group
 * is one test, so one file's tests land in several shards and each records a
 * part of it. Since 1.62 a reporter sees the whole collected suite before
 * Playwright shards it — after `--project`, `--grep` and `.only` — and may turn
 * Playwright's split off and exclude what is not its own. So the placement is
 * the one every runner's shard takes (`shardOf` in
 * `@variance-authority/sense/suites`): by the times the record holds, or
 * by file count when it holds none, every file whole, and stderr says which part.
 *
 * Below 1.62 Playwright would split the shard by test, and a run that asks for
 * one is refused by `withTestSelection`, when the configuration is evaluated and
 * before anything starts, whether `--shard` is on the command line or the
 * configuration sets `shard`.
 *
 * A file several projects run, or `repeatEach` repeats, is one file: all its
 * copies go to one shard. A setup or teardown project is Playwright's to run in
 * every shard that keeps a test depending on it, and it cannot be excluded, so
 * its files are not placed. A project none of whose files are this shard's is
 * excluded whole, so its dependencies do not run for nothing.
 */

// compass: variance-authority.reach

import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { FullConfig, FullProject, Suite, TestRun } from '@playwright/test/reporter';
import { shardOf, type SuiteTimes } from '@variance-authority/sense/suites';
import { fileOf } from './test-coordinate.js';

/** What `Reporter.preprocess` is handed. */
export interface Preprocess {
  readonly config: FullConfig;
  readonly suite: Suite;
  readonly testRun: TestRun;
}

/**
 * Keep this shard's files and exclude the rest; a run that asked for no shard
 * keeps them all. Answers the files that run, by project: what is left to
 * order, which a setup or teardown project's files are not. `beside` answers
 * the files the shard's other passes run, placed with these as one.
 */
export async function placeWholeFiles(
  { config, suite, testRun }: Preprocess,
  root: string,
  times: () => Promise<SuiteTimes>,
  say: (line: string) => void,
  beside: () => readonly string[],
): Promise<ReadonlyMap<Suite, readonly Suite[]>> {
  // FIXME: a dependency project runs, and is recorded, in every shard that keeps a test
  // depending on it, so combining the shards' records refuses its files as run by two shards.
  const dependencies = ranInEveryShard(suite.suites.flatMap((project) => project.project() ?? []));
  const placed = suite.suites.filter((project) => !dependencies.has(project.project()?.name ?? project.title));
  const running = new Map(placed.map((project) => [project, project.suites.filter((child) => child.type === 'file')]));
  const shard = config.shard;
  if (shard === null || shard === undefined) return running;
  testRun.skipSharding();
  const owners = [...running.values()].flat().map((file) => fileOf(root, file));
  const placing = [...owners, ...beside()];
  const part = shardOf(placing, { index: shard.current, count: shard.total }, await times());
  const mine = new Set(part.take.map((at) => placing[at]));
  for (const [project, files] of running) {
    const kept = files.filter((file) => mine.has(fileOf(root, file)));
    running.set(project, kept);
    if (kept.length === 0) testRun.exclude(project);
    else for (const file of files) if (!kept.includes(file)) testRun.exclude(file);
  }
  say(part.line);
  return running;
}

/** The setup and teardown projects of `projects`, by name: Playwright runs them in every shard, so none places their files. */
export function ranInEveryShard(projects: readonly FullProject[]): ReadonlySet<string> {
  return new Set(projects.flatMap(({ dependencies, teardown }) => [...dependencies, ...(teardown === undefined ? [] : [teardown])]));
}

/** A shard as Playwright numbers it, `current` from 1. */
export interface PlaywrightShard {
  readonly current: number;
  readonly total: number;
}

/**
 * Why a run asking for `shard` is refused under Playwright `version`, which
 * has no `preprocess` and would split the shard test by test; `undefined` when
 * Playwright can place it.
 */
export function shardRefusal(version: string, shard: PlaywrightShard): string | undefined {
  if (playwrightFrom(62, version)) return undefined;
  return (
    `variance-authority: refusing shard ${shard.current}/${shard.total}: Playwright ${version} would split it test by test, ` +
    'so a file could run in two shards; placing whole files needs Playwright 1.62 or newer'
  );
}

/** Whether Playwright `version` is 1.`minor` or newer. */
export function playwrightFrom(minor: number, version: string): boolean {
  const [major = 0, at = 0] = version.split('.').map((part) => Number.parseInt(part, 10));
  return major > 1 || (major === 1 && at >= minor);
}

/**
 * The version of `@playwright/test` the project at `from` resolves: the one
 * running its configuration. The peer this package was installed beside answers
 * only when `from` resolves none.
 */
export function installedPlaywright(from: string): string {
  // Read through the project's resolution: an import would answer our own copy's version.
  const read = (require: NodeJS.Require) => (require('@playwright/test/package.json') as { version: string }).version;
  try {
    return read(createRequire(resolve(from, 'package.json')));
  } catch {
    return read(createRequire(import.meta.url));
  }
}

/**
 * The reporters a command line's `--reporter` names, split at commas as
 * Playwright splits them; `undefined` when it names none, and the
 * configuration's own reporters run.
 */
export function reporterArgument(argv: readonly string[]): readonly string[] | undefined {
  for (const [at, argument] of argv.entries()) {
    const value = argument === '--reporter' ? argv[at + 1] : argument.startsWith('--reporter=') ? argument.slice('--reporter='.length) : undefined;
    if (value !== undefined) return value.split(',');
  }
  return undefined;
}
