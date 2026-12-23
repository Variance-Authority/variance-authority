// compass: variance-authority.reach.crossings
/**
 * The Node programs a walk's record holds for each test file, its last whole
 * run's with those a part of it started since added, and the tests selection
 * keeps for them through a carry.
 */

import { readFile } from 'node:fs/promises';
import { decodeTestCoverage } from '../format.js';
import type { StartedPrograms } from '../started-programs.js';
import { commit, runElsewhere, runTests, walking, type Walk } from './carry-contract.js';
import { A, B, check, effects } from './carry-stories.js';
import { narrowedFromTree } from './carry-tree.js';

const CLI = { caller: 'test/run.ts', program: 'src/cli.js' };
const WORKER = { caller: A, program: 'src/worker.js' };

/** What each file is recorded to have started; a file nobody watched is absent. */
async function startedIn(walk: Walk): Promise<Readonly<Record<string, StartedPrograms>>> {
  const { tests } = decodeTestCoverage(await readFile(walk.coverageFile));
  return Object.fromEntries(tests.flatMap(({ file, startedPrograms }) =>
    (startedPrograms !== undefined && [A, B].includes(file) ? [[file, startedPrograms]] : [])));
}

/** The files a change of a comment, which enters neither, cannot be ruled out of for what they started. */
async function keptFor(walk: Walk): Promise<Readonly<Record<string, unknown>>> {
  const { unfollowed = [], entered } = await narrowedFromTree(walk, effects({ note: false }));
  check(walk, 'the comment entered', entered.filter((test) => [A, B].includes(test)), []);
  return Object.fromEntries(unfollowed.filter(({ test }) => [A, B].includes(test)).map(({ test, started }) => [test, started]));
}

/**
 * Two tests, one of them watched, a comment, and a run of other tests that
 * carries both. A part of each then runs watched: A's start joins the one it
 * had, and B stays unwatched, because the cases that did not run may have
 * started anything. A whole run answers for the file again.
 */
export async function startedThenPartialRun(): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B], { started: { [A]: [CLI] } });
    await commit(walk, effects({ note: true }), 'a comment');
    await runElsewhere(walk);
    check(walk, 'what A started, carried, and B unwatched', await startedIn(walk), { [A]: [CLI] });
    check(walk, 'who runs for it', await keptFor(walk), { [A]: [{ ...CLI, why: 'unread' }], [B]: 'unwatched' });

    await runTests(walk, [A, B], { started: { [A]: [WORKER], [B]: [] }, partial: true });
    await runElsewhere(walk);
    check(walk, 'a part of each ran, carried', await startedIn(walk), { [A]: [WORKER, CLI] });

    await runTests(walk, [A, B], { started: { [A]: [], [B]: [CLI] } });
    check(walk, 'each ran whole again', await startedIn(walk), { [A]: [], [B]: [CLI] });
    check(walk, 'who runs for it then', await keptFor(walk), { [B]: [{ ...CLI, why: 'unread' }] });
  });
}
