/// <depends path="../../../../cli/src/bin.ts" />
// compass: variance-authority.reach.crossings
/**
 * The time a walk's record answers for each test file: its last whole run's,
 * with the time of every case a part of it ran since laid over.
 */

import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { fileTimes } from '../../recorded-durations.js';
import { openTestCoverage } from '../format-view.js';
import { BIN, cliEnv, commit, owed, runElsewhere, runTests, walking, type Walk } from './carry-contract.js';
import { A, B, check, effects } from './carry-stories.js';

type Times = Readonly<Record<string, number | undefined>>;

const timed = ([, ms]: readonly [string, number | undefined]): boolean => ms !== undefined;

/** The times the record at the walk's file holds, read in-process. */
export async function timesInProcess(walk: Walk): Promise<Times> {
  return Object.fromEntries(fileTimes(openTestCoverage(await readFile(walk.coverageFile))).filter(timed));
}

/** The same times as `variance ask slowest-tests` prints them, whole seconds, in a process of its own. */
export async function timesByCli(walk: Walk): Promise<Times> {
  const { stdout } = await promisify(execFile)(process.execPath, [BIN, 'ask', 'slowest-tests'], {
    cwd: walk.root, env: cliEnv(walk), maxBuffer: 64 * 1024 * 1024,
  });
  return Object.fromEntries([...stdout.matchAll(/^ +([\d.]+) s {2}(test\/\S+\.test\.ts)$/gm)].map(([, seconds, file]) => [file!, Number(seconds) * 1000]));
}

/**
 * Two tests timed whole, a comment, a run of other tests that carries both, and
 * a run of part of one: the case it ran brings its own time, 20 s where it took
 * 50, and the 10 s of the file that did not run stay, through one more carry.
 * The part is not recorded as a whole run. The next whole run brings its own time.
 */
export async function partialRunAfterCarry(times: (walk: Walk) => Promise<Times>): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B], { ms: 60_000, caseMs: 50_000 });
    await commit(walk, effects({ note: true }), 'a comment');
    await runElsewhere(walk);
    await runTests(walk, [A], { ms: 21_000, caseMs: 20_000, partial: true });
    check(walk, 'the time of A after a part of it ran', await times(walk), { [A]: 30_000, [B]: 60_000 });
    check(walk, 'A ran in part, so it is owed a run', await owed(walk), [A]);
    await runElsewhere(walk);
    check(walk, 'the time of A, carried', await times(walk), { [A]: 30_000, [B]: 60_000 });

    await runTests(walk, [A], { ms: 3_000 });
    check(walk, 'the time of A, run whole again', await times(walk), { [A]: 3_000, [B]: 60_000 });
  });
}
