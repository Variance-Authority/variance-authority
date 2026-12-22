import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { provesRecorded, repository } from './proves-recorded.fixture.js';

// `variance proves` over one set of sources and cases, recorded and asked through the real seam of each runner that
// repeats a case in place: the same break reads the same under each.
const fixture = 'packages/sense/test/fixtures/proves-vitest';
const bin = (path: string): string => resolve(repository, 'node_modules', path);
const config = (name: string): string => resolve(repository, fixture, name);

describe.each<[string, readonly [string, ...string[]]]>([
  ['Vitest', [process.execPath, bin('vitest/vitest.mjs'), 'run', '--config', config('vitest.config.ts')]],
  ['Jest', [process.execPath, bin('jest/bin/jest.js'), '--config', config('jest.config.mjs'), '--watchman=false', '--ci']],
])('variance proves under %s', (_, runner) => {
  const { proves, rowsOf } = provesRecorded(fixture, runner);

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

  it('charges no later attempt with what a stopped one asserts once it wakes, so a break that changes nothing reads survived', async () => {
    const answer = rowsOf(await proves('test/late.case.ts', 'src/late.ts'));

    // Negated or skipped, the condition slows the first wait past the attempt's deadline; the stopped body then fails `expected 2 to be 1` while the next attempt runs, which changes nothing and reads survived.
    expect(answer.slice(0, 18)).toEqual([
      'test/late.case.ts  in src/late.ts  1 test, 2 regions, 16 breaks in shared runs',
      '',
      '  src/late.ts:2-5  function waits  returns nothing  1/1 failed: 1 at test/late.case.ts:8',
      '  src/late.ts:3  function waits  condition negated at column 7  0/1 proven; 1 hung',
      '  src/late.ts:3  function waits  property `first` removed at column 23  0/1 proven; survived: waits twice for one',
      '  src/late.ts:3  function waits  `1` → `2` at column 30  0/1 proven; survived: waits twice for one',
      '  src/late.ts:3  function waits  property `second` removed at column 33  0/1 proven; survived: waits twice for one',
      '  src/late.ts:3  function waits  `1` → `2` at column 41  0/1 proven; survived: waits twice for one',
      '  src/late.ts:3  function waits  property `value` removed at column 44  1/1 proven: 1 at test/late.case.ts:10',
      '  src/late.ts:3  function waits  `1` → `2` at column 51  1/1 proven: 1 at test/late.case.ts:10',
      '  src/late.ts:4  function waits  property `first` removed at column 12  0/1 proven; 1 not reached',
      '  src/late.ts:4  function waits  `1050` → `1051` at column 19  0/1 proven; 1 not reached',
      '  src/late.ts:4  function waits  property `second` removed at column 25  0/1 proven; 1 not reached',
      '  src/late.ts:4  function waits  `600` → `601` at column 33  0/1 proven; 1 not reached',
      '  src/late.ts:4  function waits  property `value` removed at column 38  0/1 proven; 1 not reached',
      '  src/late.ts:4  function waits  `2` → `3` at column 45  0/1 proven; 1 not reached',
      '  src/late.ts:3  branch in waits  skipped  0/1 failed; 1 hung',
      '  src/late.ts:3  branch in waits  always taken  0/1 failed; survived: waits twice for one',
    ]);
  }, 300_000);

  it('gives each break of a case that ends its closing clean attempt otherwise than its first a run of its own, so what one attempt left in the module does not read as noticing a later break', async () => {
    const answer = rowsOf(await proves('test/leak.case.ts', 'src/leak.ts'));

    expect(answer.join('\n')).toContain('  src/leak.ts:4  function twice  returns nothing  0/1 failed; survived: remembers its first call and doubles without reading it');
    expect(answer[0]).toBe('test/leak.case.ts  in src/leak.ts  1 test, 2 regions, 4 runs');
    expect(answer.join('\n')).not.toContain('not broken');
    expect(answer).toContain('  src/leak.ts:4  function twice  `2` → `3` at column 55  0/1 proven; survived: remembers its first call and doubles without reading it');
    // The canary throws where the case enters the file, inside the case's own run, which stops it: its survivor is vouched for.
    expect(answer.filter((line) => line.startsWith('The canary'))).toEqual([]);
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

  it('reads a fine break proven at the case\'s assertion, noticed by code when the source crashes on it first, survived when the case passes under it, including a logical swap with an awaited operand', async () => {
    const answer = rowsOf(await proves('test/fine.case.ts', 'src/fine.ts'));

    expect(answer.slice(0, 15)).toEqual([
      'test/fine.case.ts  in src/fine.ts  4 tests, 5 regions, 13 breaks in shared runs',
      '',
      '  src/fine.ts:1  function settings  returns nothing  1/1 failed: 1 at src/fine.ts:2',
      '  src/fine.ts:1  function settings  property `limits` removed at column 39  0/1 proven; 1 noticed by code: 1 at src/fine.ts:2',
      '  src/fine.ts:1  function settings  property `max` removed at column 49  1/1 proven: 1 at test/fine.case.ts:6',
      '  src/fine.ts:1  function settings  `2` → `3` at column 54  1/1 proven: 1 at test/fine.case.ts:6',
      '  src/fine.ts:2  function cap  returns nothing  1/1 failed: 1 at test/fine.case.ts:6',
      '  src/fine.ts:3  function admit  returns nothing  1/1 failed: 1 at test/fine.case.ts:11',
      '  src/fine.ts:3  function admit  `===` → `!==` at column 74  1/1 proven: 1 at test/fine.case.ts:11',
      '  src/fine.ts:3  function admit  `0` → `1` at column 78  1/1 proven: 1 at test/fine.case.ts:11',
      '  src/fine.ts:3  function admit  `&&` → `||` at column 80, replace "cut === 0 && cheap" with "(cut === 0 || cheap)"  0/1 proven; survived: admits a cheap call',
      '  src/fine.ts:4  function later  returns nothing  1/1 failed: 1 at test/fine.case.ts:16',
      '  src/fine.ts:4  function later  `&&` → `||` at column 101, replace "ok && (await get())" with "(ok || (await get()))"  0/1 proven; survived: loads later',
      '  src/fine.ts:5-8  function binding  returns nothing  1/1 failed: 1 at test/fine.case.ts:20',
      '  src/fine.ts:7  function binding  `&&` → `||` at column 15, replace "pass && (eval as typeof eval)(\\"typeof _ref\\")" with "(pass || (eval as typeof eval)(\\"typeof _ref\\"))"  1/1 proven: 1 at test/fine.case.ts:20',
    ]);
  }, 300_000);

  it('names each entry of a table a function defines getters from: proven where a case reads the getter, survived where none does', async () => {
    const answer = rowsOf(await proves('test/table.case.ts', 'src/table.ts'));

    // Each entry is an array too, whose own strings go with it.
    expect(answer.filter((row) => row.includes('entry '))).toEqual([
      "  src/table.ts:4  function read  entry `['data', 'body']` removed at column 5  1/1 proven: 1 at test/table.case.ts:7",
      "  src/table.ts:5  function read  entry `['status', 'status']` removed at column 5  1/1 proven: 1 at test/table.case.ts:8",
      "  src/table.ts:6  function read  entry `['statusCode', 'status']` removed at column 5  0/1 proven; survived: reads the body and the status",
      "  src/table.ts:7  function read  entry `['statusText', 'text']` removed at column 5  0/1 proven; survived: reads the body and the status",
      "  src/table.ts:8  function read  entry `['statusMessage', 'text']` removed at column 5  0/1 proven; survived: reads the body and the status",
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

  it('reads a break noticed by code when a line of the case crashes on what it gave, and proven when an earlier check of a case rejects it', async () => {
    const answer = rowsOf(await proves('test/used.case.ts', 'src/made.ts'));

    expect(answer.slice(3, 5)).toEqual([
      '  src/made.ts:1  function made  property `at` removed at column 58  1/2 proven: 1 at test/used.case.ts:12; 1 noticed by code: 1 at test/used.case.ts:6',
      '  src/made.ts:1  function made  property `n` removed at column 64  2/2 proven: 1 at test/used.case.ts:12, 1 at test/used.case.ts:6',
    ]);
  }, 300_000);

  it('reads a break noticed by code when it sends the source into a probed file the case loaded but never entered, and that file throws', async () => {
    const answer = rowsOf(await proves('test/kept.case.ts', 'src/kept.ts'));

    expect(answer).toContain('  src/kept.ts:3  function kept  condition negated at column 50  0/1 proven; 1 noticed by code: 1 at src/guard.ts:1');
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
});
