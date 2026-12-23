// compass: variance-authority.reach.crossings
/** A walk's record moved onto a newer record of the mainline, and the run each case is read from after it. */

import { resolve } from 'node:path';
import { caseSectionsAt } from '../case-record.js';
import { commitRunsFile, readCommitRuns } from '../commit-runs-read.js';
import { decodeExecutionIndex } from '../execution-format.js';
import { repinOwnLayer } from '../milestone-repin.js';
import { testCoverageFile } from '../record-location.js';
import { lastRunsOf, testPlaces } from '../test-places.js';
import { namer, SUBJECT, type Walk } from './carry-contract.js';

/** The mainline's own record, beside the walk's over the same repository, whose tests hit `hits`. */
export function mainlineOf(walk: Walk, hits: Walk['hits']): Walk {
  const cacheRoot = resolve(walk.scratch, 'mainline');
  return { ...walk, hits, cacheRoot, coverageFile: testCoverageFile(walk.root, { cacheRoot }) };
}

/** Moves the walk's record onto `mainline`'s, recorded at `commit`. */
export async function movedOnto(walk: Walk, mainline: Walk, commit: string): Promise<void> {
  walk.actions.push({ action: 'move onto the mainline', commit });
  const moved = await repinOwnLayer(walk.coverageFile, {
    mainline: 'main', commit, fetched: '', suite: 'default', coverage: mainline.coverageFile, runs: commitRunsFile(mainline.coverageFile),
  }, walk.root);
  if (!moved.repinned) throw new Error(`the record did not move: ${moved.why}`);
}

/** The labelled regions each case of the subject entered, and the commits its evidence is dated by. */
export async function readFrom(walk: Walk): Promise<Readonly<Record<string, { readonly entered: readonly string[]; readonly at: readonly (string | undefined)[] }>>> {
  const { tests, modules } = decodeExecutionIndex(caseSectionsAt(walk.coverageFile).index!);
  const named = namer(walk);
  const entered = tests.map((): string[] => []);
  for (const block of modules.find(({ file }) => file === SUBJECT)?.blocks ?? []) {
    for (const { test, overwritten } of block.crossings) if (overwritten !== true) entered[test]!.push(named(block));
  }
  const runs = await readCommitRuns(walk.coverageFile);
  const { places } = testPlaces({ commit: runs?.commit, runs, tests: tests.map(({ file }) => file) });
  return Object.fromEntries(tests.map((test, at) => [test.id, {
    entered: entered[at]!,
    at: lastRunsOf(places.get(test.file)!, test.file, [test]).flatMap(({ runs }) => runs.map(({ commit }) => commit)),
  }]));
}
