import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense';
import { cacheRootFor, declaredSuites, mainlineReadRoot } from '@variance-authority/sense/test-selection';
import { EXIT_CLEAN } from '../exit.js';
import { writeMissedMainline } from './mainline-missed.js';
import { runProves } from './proves.js';

// `variance proves` over a suite recorded through the real Vitest seam, into a
// cache of its own, and asked with the command that runs it.
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = 'packages/sense/test/fixtures/proves-vitest';
const vitest = [process.execPath, resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--config', resolve(repository, fixture, 'vitest.config.ts')] as const;
const suite = declaredSuites(repository)?.[0]?.name;
let cache: string;
let previous: string | undefined;

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-proves-vitest-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  await promisify(execFile)(vitest[0], vitest.slice(1), { cwd: repository });
  await updateSourceIndex(repository);
  // The root is this repository, whose share is its real remote: its line is noted as having given nothing, so the
  // questions read the run above and the network plays no part.
  await writeMissedMainline(mainlineReadRoot(cacheRootFor(repository), suite!), {
    mainline: 'main',
    at: new Date().toISOString(),
    miss: { kind: 'unreadable', detail: 'not asked here' },
  });
}, 120_000);

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  await rm(cache, { recursive: true, force: true });
});

/** What `variance proves` prints for `file` and `source`, or every file its tests entered where `source` is undefined, run by Vitest on that file alone, the file asked as `spelt`. */
async function proves(file: string, source: string | undefined, spelt = `${fixture}/${file}`): Promise<string[]> {
  let out = '';
  const code = await runProves(
    { command: 'proves', file: spelt, ...(source === undefined ? {} : { source: `${fixture}/${source}` }), run: [...vitest, `${fixture}/${file}`] },
    { out: (text) => { out += text; } },
    repository,
  );
  expect(code).toBe(EXIT_CLEAN);
  return out.split('\n');
}

/** The rows of `answer`, the fixture's folder left off and its seconds left out. */
const rowsOf = (answer: readonly string[]): string[] => answer.map((line) => line.replaceAll(`${fixture}/`, '').replace(/(,| in) [\d.]+ s$/, ''));

describe('variance proves under Vitest', () => {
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

  it('names a break a case hung on as hung, gives it a run of its own, and judges the case\'s other breaks in another shared pass without it', async () => {
    const answer = rowsOf(await proves('test/loop.case.ts', 'src/loop.ts'));

    // The negated condition and the skipped branch each leave `step` returning what it was given, so the loop never ends.
    expect(answer.slice(0, 10)).toEqual([
      'test/loop.case.ts  in src/loop.ts  2 tests, 3 regions, 6 breaks in shared runs and 2 in runs of their own',
      '',
      '  src/loop.ts:2-5  function step  returns nothing  1/1 failed: 1 at test/loop.case.ts:7',
      '  src/loop.ts:3  function step  condition negated at column 7  0/1 proven; 1 hung',
      '  src/loop.ts:3  function step  `<` → `<=` at column 9  0/1 proven; survived: counts to three by steps',
      '  src/loop.ts:3  function step  `3` → `4` at column 11  0/1 proven; survived: counts to three by steps',
      '  src/loop.ts:3  function step  `1` → `2` at column 25  1/1 proven: 1 at test/loop.case.ts:7',
      '  src/loop.ts:3  branch in step  skipped  0/1 failed; 1 hung',
      '  src/loop.ts:3  branch in step  always taken  0/1 failed; survived: counts to three by steps',
      '  src/loop.ts:6  function label  returns nothing  1/1 failed: 1 at test/loop.case.ts:11',
    ]);
  }, 300_000);

  it('does not answer for two tests of one name by the first, when the run stalls before the second starts', async () => {
    const answer = rowsOf(await proves('test/same.case.ts', 'src/same.ts'));

    // The first test alone survives each of these, and the second, which catches them, never started in the run that stalled.
    const bumped = answer.filter((row) => /function f\d  `\d` → /.test(row));
    expect(bumped).toHaveLength(5);
    for (const row of bumped) expect(row).toContain('0/1 proven; 1 not judged');
  }, 300_000);

  it('names a break whose wait never settles hung in the shared run, at the deadline its case\'s own attempt gives, and judges the case\'s other breaks there too, without waiting out the runner\'s own limit on the stopped attempt', async () => {
    const started = performance.now();
    const answer = rowsOf(await proves('test/wait.case.ts', 'src/wait.ts'));

    // The hanging case lets each attempt run for 60 s: a run that waited out that limit on its stopped attempt would take more than a minute.
    expect(performance.now() - started).toBeLessThan(30_000);

    // A run of its own per hanging break would follow if the shared run had waited for the whole run's deadline and gone quiet.
    expect(answer.slice(0, 7)).toEqual([
      'test/wait.case.ts  in src/wait.ts  2 tests, 2 regions, 5 breaks in shared runs',
      '',
      '  src/wait.ts:2-4  function settle  returns nothing  0/1 failed; 1 hung',
      '  src/wait.ts:3  function settle  call removed at column 3  0/1 proven; 1 hung',
      '  src/wait.ts:3  function settle  `1` → `2` at column 20  0/1 proven; survived: waits for its timer',
      '  src/wait.ts:5  function twice  returns nothing  1/1 failed: 1 at test/wait.case.ts:10',
      '  src/wait.ts:5  function twice  `2` → `3` at column 55  1/1 proven: 1 at test/wait.case.ts:10',
    ]);
  }, 300_000);

  it('judges a case\'s later breaks after one it hung on inside an awaited assertion, which the runner would otherwise wait for at the end of every later attempt', async () => {
    const answer = rowsOf(await proves('test/awaited.case.ts', 'src/awaited.ts'));

    expect(answer.slice(0, 5)).toEqual([
      'test/awaited.case.ts  in src/awaited.ts  1 test, 1 region, 3 breaks in shared runs',
      '',
      '  src/awaited.ts:2-4  function settle  returns nothing  0/1 failed; 1 hung',
      '  src/awaited.ts:3  function settle  call removed at column 3  0/1 proven; 1 hung',
      '  src/awaited.ts:3  function settle  `1` → `2` at column 20  0/1 proven; survived: expects its timer to settle',
    ]);
  }, 300_000);

  it('names a break whose wait outlasts the runner\'s limit and then settles hung in the shared run, and fails none of its case\'s later attempts when it settles', async () => {
    const answer = rowsOf(await proves('test/pace.case.ts', 'src/pace.ts'));

    // Negated, the condition waits 600 ms, past the case's 500 ms limit: settling then, it would fail whichever later attempt was running, had the limit not been ended as it stopped.
    expect(answer.slice(0, 10)).toEqual([
      'test/pace.case.ts  in src/pace.ts  1 test, 2 regions, 8 breaks in shared runs',
      '',
      '  src/pace.ts:2-5  function pace  returns nothing  0/1 failed; 1 hung',
      '  src/pace.ts:3  function pace  condition negated at column 7  0/1 proven; 1 hung',
      '  src/pace.ts:3  function pace  call removed at column 14  0/1 proven; 1 hung',
      '  src/pace.ts:3  function pace  `1` → `2` at column 31  0/1 proven; survived: waits a moment',
      '  src/pace.ts:4  function pace  call removed at column 8  0/1 proven; 1 not reached',
      '  src/pace.ts:4  function pace  `600` → `601` at column 25  0/1 proven; 1 not reached',
      '  src/pace.ts:3  branch in pace  skipped  0/1 failed; 1 hung',
      '  src/pace.ts:3  branch in pace  always taken  0/1 failed; survived: waits a moment',
    ]);
  }, 300_000);

  it('gives each break of a case that ends its closing clean attempt otherwise than its first a run of its own, so what one attempt left in the module does not read as noticing a later break', async () => {
    const answer = rowsOf(await proves('test/leak.case.ts', 'src/leak.ts'));

    expect(answer.join('\n')).toContain('  src/leak.ts:4  function twice  returns nothing  0/1 failed; survived: remembers its first call and doubles without reading it');
    expect(answer[0]).toBe('test/leak.case.ts  in src/leak.ts  1 test, 2 regions, 4 runs');
    expect(answer.join('\n')).not.toContain('not broken');
    expect(answer).toContain('  src/leak.ts:4  function twice  `2` → `3` at column 55  0/1 proven; 1 not judged');
    // The canary throws where the case enters the file, inside the case's own run, which stops it: its survivor is vouched for.
    expect(answer.filter((line) => line.startsWith('The canary'))).toEqual([]);
  }, 300_000);

  it('answers a fine break that cases running at once pass under, in a run of its own, as not judged, since that run cannot tell a break the cases passed from one they never reached', async () => {
    const answer = rowsOf(await proves('test/guarded.case.ts', 'src/guarded.ts')).join('\n');

    expect(answer).toContain('  src/guarded.ts:1  function guard  `2` → `3` at column 66  0/2 proven; 2 not judged');
    expect(answer).toContain('  src/guarded.ts:1  function guard  condition negated at column 48  2/2 proven: 1 at test/guarded.case.ts:13, 1 at test/guarded.case.ts:8');
    expect(answer).not.toContain('survived');
  }, 300_000);

  it('answers a fine break whose switch cannot go in as not broken, and gives it no run of its own', async () => {
    const answer = rowsOf(await proves('test/joined.case.ts', 'src/joined.ts')).join('\n');

    expect(answer).toContain('  src/joined.ts:4  function go  `<` → `<=` at column 5  not broken: it starts a statement after a line it could join, so its switch cannot go in front of it');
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

  it('starts no run of its own when the shared runs judged every break of the file', async () => {
    const answer = rowsOf(await proves('test/pair.case.ts', 'src/pair.ts'));

    expect(answer.slice(0, 6)).toEqual([
      'test/pair.case.ts  in src/pair.ts  2 tests, 2 regions, 4 breaks in shared runs',
      '',
      '  src/pair.ts:1  function left  returns nothing  1/1 failed: 1 at test/pair.case.ts:6',
      '  src/pair.ts:1  function left  `1` → `2` at column 54  1/1 proven: 1 at test/pair.case.ts:6',
      '  src/pair.ts:2  function right  returns nothing  1/1 failed: 1 at test/pair.case.ts:10',
      '  src/pair.ts:2  function right  `1` → `2` at column 55  1/1 proven: 1 at test/pair.case.ts:10',
    ]);
  }, 300_000);

  it('reads a fine break proven at the case\'s assertion, noticed by code when the source crashes on it first, survived when the case passes under it, and not broken where its switch cannot go in, while a whole function that returns nothing only reads failed', async () => {
    const answer = rowsOf(await proves('test/fine.case.ts', 'src/fine.ts'));

    expect(answer.slice(0, 13)).toEqual([
      'test/fine.case.ts  in src/fine.ts  3 tests, 4 regions, 10 breaks in shared runs',
      '',
      '  src/fine.ts:1  function settings  returns nothing  1/1 failed: 1 at src/fine.ts:2',
      '  src/fine.ts:1  function settings  property `limits` removed at column 39  0/1 proven; 1 noticed by code: 1 at src/fine.ts:2',
      '  src/fine.ts:1  function settings  property `max` removed at column 49  1/1 proven: 1 at test/fine.case.ts:6',
      '  src/fine.ts:1  function settings  `2` → `3` at column 54  1/1 proven: 1 at test/fine.case.ts:6',
      '  src/fine.ts:2  function cap  returns nothing  1/1 failed: 1 at test/fine.case.ts:6',
      '  src/fine.ts:3  function admit  returns nothing  1/1 failed: 1 at test/fine.case.ts:11',
      '  src/fine.ts:3  function admit  `===` → `!==` at column 74  1/1 proven: 1 at test/fine.case.ts:11',
      '  src/fine.ts:3  function admit  `0` → `1` at column 78  1/1 proven: 1 at test/fine.case.ts:11',
      '  src/fine.ts:3  function admit  `&&` → `||` at column 80  0/1 proven; survived: admits a cheap call',
      '  src/fine.ts:4  function later  returns nothing  1/1 failed: 1 at test/fine.case.ts:16',
      '  src/fine.ts:4  function later  `&&` → `||` at column 101  not broken: its right side awaits or yields, which a switch cannot hold back',
    ]);
  }, 300_000);

  it('plans no break in a region at the top level of a module the test file imports as it loads, which counts as loaded', async () => {
    const answer = rowsOf(await proves('test/flag.case.ts', 'src/flag.ts'));

    expect(answer.filter((line) => line.startsWith('  src/flag.ts:'))).toEqual([
      '  src/flag.ts:5  function doubled  returns nothing  1/1 failed: 1 at test/flag.case.ts:7',
      '  src/flag.ts:5  function doubled  `2` → `3` at column 49  1/1 proven: 1 at test/flag.case.ts:7',
    ]);
  }, 300_000);

  it('reads a break proven when the asked test file judges it with a plain throw of its own, not an assertion library\'s', async () => {
    const answer = rowsOf(await proves('test/judged.case.ts', 'src/judged.ts'));

    expect(answer.slice(2, 4)).toEqual([
      '  src/judged.ts:1  function judged  returns nothing  1/1 failed: 1 at test/judged.case.ts:8',
      '  src/judged.ts:1  function judged  `1` → `2` at column 56  1/1 proven: 1 at test/judged.case.ts:8',
    ]);
  }, 300_000);

  it('reads a fine break proven when a helper the record does not probe judges it', async () => {
    const answer = rowsOf(await proves('test/helped.case.ts', 'src/judged.ts'));

    expect(answer).toContain('  src/judged.ts:1  function judged  `1` → `2` at column 56  1/1 proven: 1 at test/is-two.ts:1');
  }, 300_000);

  it('reads a break noticed by code when a source file the asked one hands its result to crashes on it', async () => {
    const answer = rowsOf(await proves('test/handed.case.ts', 'src/made.ts'));

    expect(answer.slice(2, 5)).toEqual([
      '  src/made.ts:1  function made  returns nothing  1/1 failed: 1 at src/read.ts:1',
      '  src/made.ts:1  function made  property `at` removed at column 58  0/1 proven; 1 noticed by code: 1 at src/read.ts:1',
      '  src/made.ts:1  function made  property `n` removed at column 64  1/1 proven: 1 at test/handed.case.ts:7',
    ]);
  }, 300_000);

  it('reads a break noticed by code when it sends the source into a probed file the case loaded but never entered, and that file throws', async () => {
    const answer = rowsOf(await proves('test/kept.case.ts', 'src/kept.ts'));

    expect(answer).toContain('  src/kept.ts:3  function kept  condition negated at column 50  0/1 proven; 1 noticed by code: 1 at src/guard.ts:1');
  }, 300_000);

  it('reads a break proven at an assertion in the asked file however the file is spelt', async () => {
    const answer = rowsOf(await proves('test/fine.case.ts', 'src/fine.ts', `./${fixture}/test/fine.case.ts`));

    expect(answer).toContain('  src/fine.ts:1  function settings  `2` → `3` at column 54  1/1 proven: 1 at test/fine.case.ts:6');
  }, 300_000);

  it('breaks a region only a case that ran no expect entered, and answers it from the run: survived where nothing checks it', async () => {
    const answer = rowsOf(await proves('test/quiet.case.ts', 'src/quiet.ts'));

    expect(answer[0]).toBe('test/quiet.case.ts  in src/quiet.ts  2 tests, 2 regions, 4 breaks in shared runs');
    expect(answer).toEqual(expect.arrayContaining([
      '  src/quiet.ts:1  function checked  returns nothing  1/1 failed: 1 at test/quiet.case.ts:6',
      '  src/quiet.ts:2  function unchecked  returns nothing  0/1 failed; survived: only calls',
      '  src/quiet.ts:2  function unchecked  `1` → `2` at column 59  0/1 proven; survived: only calls',
    ]));
    expect(answer.join('\n')).not.toContain('predicted');
  }, 300_000);

  it('reads a break proven when a case judges by throwing an assertion of node:assert, with no expect called', async () => {
    const answer = rowsOf(await proves('test/thrown.case.ts', 'src/thrown.ts'));

    expect(answer).toContain('  src/thrown.ts:1  function doubled  `2` → `3` at column 57  1/1 proven: 1 at test/thrown.case.ts:6');
    expect(answer.join('\n')).not.toContain('predicted');
  }, 300_000);

  it('asked again over the files as they were, answers every break from the verdicts the record\'s reads keep, and runs nothing', async () => {
    const first = rowsOf(await proves('test/pair.case.ts', 'src/pair.ts'));

    const second = rowsOf(await proves('test/pair.case.ts', 'src/pair.ts'));

    expect(second).toEqual(['test/pair.case.ts  in src/pair.ts  2 tests, 2 regions, 4 breaks reused from earlier asks', ...first.slice(1)]);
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
