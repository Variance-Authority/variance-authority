/**
 * The order Playwright starts a project's files in, by the rule every runner
 * shares (`runOrder` in `@variance-authority/sense/test-selection`): set from
 * the reporter's `preprocess`, with or without `--shard`.
 *
 * After `preprocess` returns, Playwright walks each project suite's entries to
 * make the test groups its workers take, in that order, and `Suite.entries()`
 * answers the array it walks. So the files are sorted there, and nothing else
 * moves: the tests of a file, the projects, and a setup or teardown project
 * keep Playwright's order. Playwright starts together the files that share worker
 * options, and the copies `--repeat-each` makes, so the rule holds inside each
 * such group. `--shuffle` orders the groups again afterwards, by
 * its seed and each group's first test, and gives the order it would have given.
 *
 * Playwright hands a reporter nothing about the tests that failed last time,
 * so unlike under Vitest and Jest those do not go first; `--last-failed` runs
 * them alone.
 */

// compass: variance-authority.reach

import type { Suite } from '@playwright/test/reporter';
import { lineOf, runOrder, type ChangeHops, type RunOrder, type SuiteTimes } from '@variance-authority/sense/test-selection';
import { fileOf } from './test-coordinate.js';

export interface FileOrder {
  readonly times: () => Promise<SuiteTimes>;
  readonly hops: (times: SuiteTimes) => Promise<ChangeHops | undefined>;
  readonly say: (line: string) => void;
}

/** Sort each project's own entries so the files of it that run start in the order the rule gives. */
export async function orderFiles(
  running: ReadonlyMap<Suite, readonly Suite[]>,
  root: string,
  { times, hops, say }: FileOrder,
): Promise<void> {
  if (![...running.values()].some((files) => files.length > 1)) return;
  const read = await times();
  const near = await hops(read);
  const said: RunOrder[] = [];
  for (const [project, files] of running) {
    if (files.length === 0) continue;
    const given = runOrder(files.map((file) => fileOf(root, file)), { times: read, ...(near === undefined ? {} : { hops: near }) });
    said.push(given);
    if (given.order === undefined) continue;
    const rank = new Map(given.order.map((at, place) => [files[at], place]));
    const place = (entry: unknown) => rank.get(entry as Suite) ?? -1;
    project.entries().sort((one, other) => place(one) - place(other));
  }
  const { line } = lineOf(said);
  if (line !== undefined) say(line);
}
