import { testsRan } from '@variance-authority/sense/journeys';
import { keptStrength, type KeptBreak } from '@variance-authority/sense/protection';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { provesRecorded, repository } from './proves-recorded.fixture.js';

// `variance proves` over a suite recorded through the real Vitest seam, into a
// cache of its own, and asked with the command that runs it.
const fixture = 'packages/sense/test/fixtures/proves-vitest';
const recorded = (config: string) => provesRecorded(fixture, [
  process.execPath, resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--config', resolve(repository, fixture, config),
]);

describe('variance proves under two Vitest projects', () => {
  const { proves, rowsOf } = recorded('vitest.projects.config.ts');

  it('counts a test as failed when either project\'s copy fails, as survived when both pass, and as not judged when one passes and the other never started', async () => {
    const answer = rowsOf(await proves('test/projects.case.ts', 'src/projects.ts'));

    expect(answer.filter((row) => row.includes('returns nothing'))).toEqual([
      expect.stringMatching(/function rate {2}returns nothing {2}1\/1 failed: 1 at test\/projects\.case\.ts:12$/u),
      expect.stringMatching(/function unread {2}returns nothing {2}0\/1 failed; survived: reads the rate$/u),
      expect.stringMatching(/function setUp {2}returns nothing {2}0\/1 failed; 1 not judged$/u),
      // The shared runs reach it too, and repeat only the copy that checks nothing.
      expect.stringMatching(/function fee {2}returns nothing {2}1\/1 failed: 1 at test\/projects\.case\.ts:12$/u),
    ]);
    expect(answer.filter((row) => row.includes('function fee  `9`'))).toEqual([expect.stringContaining('1/1 proven: 1 at test/projects.case.ts:12')]);
  }, 300_000);
});

describe('variance proves under Vitest', () => {
  const { proves, rowsOf } = recorded('vitest.config.ts');

  it('judges every break a case reached in shared runs, and each its module reaches as it loads in a run of its own', async () => {
    const answer = rowsOf(await proves('test/many.case.ts', 'src/many.ts'));
    const first = Array.from({ length: 20 }, (_, at) => {
      const head = `  src/many.ts:${at + 2}  function f${String(at).padStart(2, '0')}`;
      return [
        `${head}  returns nothing  1/2 failed: 1 at test/many.case.ts:7; survived: calls every function and reads nothing`,
        `${head}  \`${at}\` → \`${at + 1}\` at column 53  1/2 proven: 1 at test/many.case.ts:7; survived: calls every function and reads nothing`,
      ];
    }).flat();

    expect(answer.join('\n')).not.toContain('not tried');
    // Each row is what a run of its own per break gives.
    // f20 is entered only by the case that runs no assertion; its breaks run like any other, and survive.
    expect(answer.slice(0, 4)).toEqual([
      'test/many.case.ts  in src/many.ts  3 tests, 22 regions, 42 breaks in shared runs and 2 in runs of their own',
      '',
      '  src/many.ts:22  function f20  returns nothing  0/1 failed; survived: calls every function and reads nothing',
      '  src/many.ts:22  function f20  `20` → `21` at column 53  0/1 proven; survived: calls every function and reads nothing',
    ]);
    expect(answer).toEqual(expect.arrayContaining([
      '  src/many.ts:23  function boot  returns nothing  1/1 failed: 1 at test/many.case.ts:15',
      '  src/many.ts:23  function boot  `7` → `8` at column 41  1/1 proven: 1 at test/many.case.ts:15',
    ]));
    expect(answer.filter((row) => /^  src\/many\.ts:([2-9]|1\d|2[01])  /u.test(row))).toEqual(first);
  }, 300_000);

  it('does not answer for two tests of one name by the first, when the run stalls before the second starts', async () => {
    const answer = rowsOf(await proves('test/same.case.ts', 'src/same.ts'));

    // The first test survives each of these, and the second, which catches them, never started in the run that stalled: a run of its own says so.
    const bumped = answer.filter((row) => /function f\d  `\d` → /.test(row));
    expect(bumped).toHaveLength(5);
    for (const row of bumped) expect(row).toContain('1/1 proven: 1 at test/same.case.ts:17');
    // A run of its own runs both, and is read from both.
    const emptied = answer.filter((row) => /function (f\d|unread)  returns nothing/.test(row));
    expect(emptied.filter((row) => row.includes('1/1 failed: 1 at test/same.case.ts:17'))).toHaveLength(5);
    expect(emptied.filter((row) => row.includes('0/1 failed; survived: calls every function'))).toEqual([expect.stringContaining('function unread')]);
  }, 300_000);

  it('answers a fine break that cases running at once pass under, in a run of its own, as not judged, since that run cannot tell a break the cases passed from one they never reached', async () => {
    const answer = rowsOf(await proves('test/guarded.case.ts', 'src/guarded.ts')).join('\n');

    expect(answer).toContain('  src/guarded.ts:1  function guard  `2` → `3` at column 66  0/2 proven; 2 not judged');
    expect(answer).toContain('  src/guarded.ts:1  function guard  condition negated at column 48  2/2 proven: 1 at test/guarded.case.ts:13, 1 at test/guarded.case.ts:8');
    expect(answer).not.toContain('survived');
  }, 300_000);

  it('asks an always-taken branch of the cases recorded in its enclosing loop', async () => {
    const answer = rowsOf(await proves('test/loop-guard.case.ts', 'src/loop-guard.ts'));

    expect(answer.filter((row) => row.includes('branch in firstNegative  always taken'))).toEqual([
      '  src/loop-guard.ts:3-5  branch in firstNegative  always taken  1/2 failed: 1 at test/loop-guard.case.ts:9; survived: takes the branch',
    ]);
    // A case of the region around a branch that never reached its condition is not reached in the shared run, which needs no run of its own to say so; the first ask of the file runs every break.
    expect(answer[0]).toBe('test/loop-guard.case.ts  in src/loop-guard.ts  9 tests, 12 regions, 37 breaks in shared runs');
  }, 300_000);

  it('looks past an ambiguous owner for the cases of an always-taken branch', async () => {
    const answer = rowsOf(await proves('test/loop-guard.case.ts', 'src/loop-guard.ts'));
    const row = answer.find((each) => each.startsWith('  src/loop-guard.ts:13-15  branch') && each.includes('always taken'));

    expect(row).toContain('1/4 failed');
    expect(row).toContain('2 not reached');
  }, 300_000);

  it('keeps the ambiguous region of the function named in the ask', async () => {
    const answer = rowsOf(await proves('test/loop-guard.case.ts', 'src/loop-guard.ts', { scope: 'b' }));

    expect(answer).toContainEqual(expect.stringContaining('branch in b  not broken: its recording holds no one region at its lines'));
  }, 300_000);

  it('answers a fine break whose switch cannot go in as not broken, and gives it no run of its own', async () => {
    const answer = rowsOf(await proves('test/joined.case.ts', 'src/joined.ts')).join('\n');

    expect(answer).toContain('  src/joined.ts:4  function go  `<` → `<=` at column 5  not broken: it starts a statement after a line it could join, so its switch cannot go in front of it');
  }, 300_000);

  it('vouches for the survivors of a function the module also calls as it loads, the canary thrown only inside a test', async () => {
    const answer = rowsOf(await proves('test/loaded.case.ts', 'src/loaded.ts'));

    expect(answer.filter((row) => row.includes('function double  returns nothing'))).toEqual([
      expect.stringMatching(/^ {2}src\/loaded\.ts:1-3 {2}function double {2}returns nothing {2}1\/2 failed: 1 at test\/loaded\.case\.ts:5; survived: only calls$/u),
    ]);
    expect(answer.filter((row) => row.includes('canary'))).toEqual([]);
  }, 300_000);

  it('names a passing test that reached a fine break in a function the module also calls as it loads as surviving it', async () => {
    const answer = rowsOf(await proves('test/loaded.case.ts', 'src/loaded.ts'));

    expect(answer.filter((row) => row.includes('function double  `'))).toEqual([
      expect.stringMatching(/ {2}1\/2 proven: 1 at test\/loaded\.case\.ts:5; survived: only calls$/u),
    ]);
  }, 300_000);

  it('vouches for no survivor when a case catches what the code it calls throws, and passes all the same', async () => {
    const answer = rowsOf(await proves('test/caught.case.ts', 'src/caught.ts'));

    expect(answer).toContain('The canary said nothing, so no survivor is vouched for: with src/caught.ts made to throw where they entered it, caught > reads a number, falling back when the read throws still ended without stopping.');
    // It says nothing, and the break is judged all the same.
    expect(answer.join('\n')).toContain('  src/caught.ts:1-3  function parsed  returns nothing  1/1 failed');
  }, 300_000);

  it('vouches for no survivor when a case catches what a file it entered throws, though the file the most cases entered is another', async () => {
    const answer = rowsOf(await proves('test/apart.case.ts', undefined));

    expect(answer).toContain('The canary said nothing, so no survivor is vouched for: with src/apart.ts, src/caught.ts made to throw where they entered them, apart > reads a number, falling back when the read throws still ended without stopping.');
  }, 300_000);

  it('judges the breaks of a case that asserts the code it calls throws, rather than refusing them', async () => {
    const answer = rowsOf(await proves('test/checked.case.ts', 'src/checked.ts'));

    expect(answer.join('\n')).toContain('  src/checked.ts:1-4  function checked  returns nothing  1/1 failed');
  }, 300_000);

  it('gives each break a process the case starts reaches a run of its own, since its switch is off in every process but the runner\'s', async () => {
    const answer = rowsOf(await proves('test/child.case.ts', 'src/child.mjs'));

    expect(answer.slice(0, 3)).toEqual([
      'test/child.case.ts  in src/child.mjs  1 test, 1 region, 1 run',
      '',
      '  src/child.mjs:1-3  function greet  returns nothing  1/1 failed: 1 at test/child.case.ts:9',
    ]);
  }, 300_000);

  it('plans no break in a region at the top level of a module the test file imports as it loads, which counts as loaded', async () => {
    const answer = rowsOf(await proves('test/flag.case.ts', 'src/flag.ts'));

    expect(answer.filter((line) => line.startsWith('  src/flag.ts:'))).toEqual([
      '  src/flag.ts:5  function doubled  returns nothing  1/1 failed: 1 at test/flag.case.ts:7',
      '  src/flag.ts:5  function doubled  `2` → `3` at column 49  1/1 proven: 1 at test/flag.case.ts:7',
    ]);
  }, 300_000);

  it('reads a break proven at an assertion in the asked file however the file is spelt', async () => {
    const answer = rowsOf(await proves('test/fine.case.ts', 'src/fine.ts', { spelt: `./${fixture}/test/fine.case.ts` }));

    expect(answer).toContain('  src/fine.ts:1  function settings  `2` → `3` at column 54  1/1 proven: 1 at test/fine.case.ts:6');
  }, 300_000);

  it('asked again over the files as they were, answers every break from the verdicts the record\'s reads keep, and runs nothing', async () => {
    const first = rowsOf(await proves('test/pair.case.ts', 'src/pair.ts'));

    const second = rowsOf(await proves('test/pair.case.ts', 'src/pair.ts'));

    expect(second).toEqual(['test/pair.case.ts  in src/pair.ts  2 tests, 2 regions, 4 breaks reused from earlier asks', ...first.slice(1)]);

    const file = `${fixture}/test/pair.case.ts`;
    const original = testsRan(repository, file, 'reads left').find(({ ran }) => ran.test != null);
    expect(original?.suite).toBeDefined();
    const breaks: KeptBreak[] = [];
    await keptStrength(repository, (one) => breaks.push(one));
    expect(breaks.filter((one) => one.file === `${fixture}/src/pair.ts`)).toContainEqual(expect.objectContaining({
      verdict: 'proven',
      test: { file, name: 'reads left', id: original!.ran.test!.id, suite: original!.suite },
    }));
  }, 300_000);

  it('gives a region break a run of its own when a case of it fails after its closing attempt ended, in the teardown of a hook around it, and answers a fine break with the cases the shared runs judged, the other not judged', async () => {
    const answer = rowsOf(await proves('test/around.case.ts', 'src/around.ts'));

    expect(answer.slice(0, 4)).toEqual([
      'test/around.case.ts  in src/around.ts  2 tests, 1 region, 1 break in shared runs and 1 in a run of its own',
      '',
      '  src/around.ts:1  function less  returns nothing  2/2 failed: 1 at test/around.case.ts:14, 1 at test/around.case.ts:19',
      '  src/around.ts:1  function less  `1` → `2` at column 54  1/2 proven: 1 at test/around.case.ts:19; 1 not judged',
    ]);
  }, 300_000);

  it('gives each break of a file whose cases run at once a run of its own', async () => {
    const answer = rowsOf(await proves('test/concurrent.case.ts', 'src/pair.ts'));

    expect(answer[0]).toBe('test/concurrent.case.ts  in src/pair.ts  2 tests, 2 regions, 4 runs');
    expect(answer.join('\n')).not.toContain('not broken');
  }, 300_000);
});
