import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { provesRecorded, repository } from './proves-recorded.fixture.js';

// `variance proves` over a suite recorded through the real Jest seam, and asked with the command that runs it.
const fixture = 'packages/sense/test/fixtures/proves-jest';
const recorded = (config: string) => provesRecorded(fixture, [
  process.execPath, resolve(repository, 'node_modules/jest/bin/jest.js'), '--config', resolve(repository, fixture, config), '--watchman=false', '--ci',
]);

describe('variance proves under Jest', () => {
  const { proves, rowsOf } = recorded('jest.config.mjs');

  it('counts a test as failed when Jest fails it after its body ended, by a snapshot, in a hook or by an expected failure that did not come, and as survived when Jest passes it', async () => {
    const answer = rowsOf(await proves('test/greet.case.ts', 'src/greet.ts'));

    expect(answer.filter((row) => row.includes('function greet'))).toEqual([
      expect.stringMatching(/^ {2}src\/greet\.ts:1-3 {2}function greet {2}returns nothing {2}4\/5 failed: .*; survived: checks nothing$/u),
    ]);
    // The expected failure passes on the canary's throw, and the other tests' survivors are vouched for all the same.
    expect(answer.filter((row) => row.includes('canary'))).toEqual([]);
  }, 120_000);

  it('vouches for the survivors of a function the module also calls as it loads, the canary thrown only inside a test', async () => {
    const answer = rowsOf(await proves('test/loaded.case.ts', 'src/loaded.ts'));

    expect(answer.filter((row) => row.includes('function double  returns nothing'))).toEqual([
      expect.stringMatching(/^ {2}src\/loaded\.ts:1-3 {2}function double {2}returns nothing {2}1\/2 failed: 1 at test\/loaded\.case\.ts:4; survived: only calls$/u),
    ]);
    expect(answer.filter((row) => row.includes('canary'))).toEqual([]);
  }, 120_000);

  it('names a passing test that reached a fine break in a function the module also calls as it loads as surviving it', async () => {
    const answer = rowsOf(await proves('test/loaded.case.ts', 'src/loaded.ts'));

    expect(answer.filter((row) => row.includes('function double  `'))).toEqual([
      expect.stringMatching(/ {2}1\/2 proven: 1 at test\/loaded\.case\.ts:4; survived: only calls$/u),
    ]);
  }, 120_000);

  it('repeats a case that a snapshot, a hook after it, its callback or an error nothing caught fails, in the shared runs, and names the callback that never comes hung', async () => {
    const started = performance.now();
    const answer = rowsOf(await proves('test/repeated.case.ts', 'src/repeated.ts'));

    // The case that waits for its callback has a limit of 60 s, which no stopped attempt waits out.
    expect(performance.now() - started).toBeLessThan(40_000);
    expect(answer[0]).toBe('test/repeated.case.ts  in src/repeated.ts  7 tests, 9 regions, 20 breaks in shared runs');
    const fine = answer.filter((row) => /→|call removed/u.test(row));
    expect(fine).toEqual([
      expect.stringMatching(/function price {2}`1` → `2` at column \d+ {2}1\/1 proven: 1 at test\/repeated\.case\.ts:12$/u),
      expect.stringMatching(/function total {2}`2` → `3` at column \d+ {2}1\/1 proven: 1 at test\/repeated\.case\.ts:6$/u),
      expect.stringMatching(/function tell {2}call removed at column \d+ {2}0\/1 proven; 1 hung$/u),
      expect.stringMatching(/function tell {2}`1` → `2` at column \d+ {2}0\/1 proven; survived: waits for its callback$/u),
      expect.stringMatching(/function stray {2}`3` → `4` at column \d+ {2}1\/1 proven: 1 at test\/repeated\.case\.ts:26$/u),
      // A rejection nothing handled fails its own attempt, and not the one after it.
      expect.stringMatching(/function drift {2}`4` → `5` at column \d+ {2}1\/1 proven: 1 at test\/repeated\.case\.ts:35$/u),
      expect.stringMatching(/function unread {2}`5` → `6` at column \d+ {2}0\/1 proven; survived: checks in a promise nothing waits for$/u),
      // The case fakes its clock and loads the module again: the deadline that stops it is real time, and the break is switched in the copy it loaded.
      expect.stringMatching(/function later\/Promise\.arg0 {2}call removed at column \d+ {2}0\/1 proven; 1 hung$/u),
      expect.stringMatching(/function later\/Promise\.arg0 {2}`1` → `2` at column \d+ {2}0\/1 proven; survived: checks a module loaded again, on a faked clock$/u),
      expect.stringMatching(/function later\/Promise\.arg0 {2}`6` → `7` at column \d+ {2}1\/1 proven: 1 at test\/repeated\.case\.ts:47$/u),
      // Its failure is what keeps the callback from coming, so it is not hung.
      expect.stringMatching(/function told {2}`7` → `8` at column \d+ {2}1\/1 proven: 1 at test\/repeated\.case\.ts:56$/u),
    ]);
  }, 120_000);

  it('tells a failed check from a crash in a run of its own, by the name of the error Jest reports without one', async () => {
    const answer = rowsOf(await proves('test/own.case.ts', 'src/own.ts'));

    expect(answer.filter((row) => /→/u.test(row))).toEqual([
      expect.stringMatching(/function add {2}`1` → `2` .*1\/1 proven: 1 at test\/own\.case\.ts:8$/u),
      expect.stringMatching(/function pick {2}`7` → `8` .*1\/1 proven: 1 at test\/own\.case\.ts:12$/u),
      expect.stringMatching(/function pick {2}`1` → `2` .*0\/1 proven; 1 noticed by code: 1 at test\/own\.case\.ts:12$/u),
      expect.stringMatching(/function take {2}`3` → `4` .*1\/1 proven: 1 at test\/own\.case\.ts:16$/u),
    ]);
  }, 120_000);

  it('keeps the failure of a case that ended before a run of its own reached its deadline', async () => {
    const answer = rowsOf(await proves('test/deadline.case.ts', 'src/ready.ts'));

    expect(answer.filter((row) => row.includes('function ready'))).toEqual([
      expect.stringMatching(/function ready {2}returns nothing {2}1\/2 failed: 1 at test\/deadline\.case\.ts:4; 1 hung$/u),
    ]);
  }, 120_000);

  it('keeps an exhausted retry as failed and a pending one as hung', async () => {
    const answer = rowsOf(await proves('test/deadline-retry.case.ts', 'src/ready.ts'));

    expect(answer.filter((row) => row.includes('function ready'))).toEqual([
      expect.stringMatching(/function ready {2}returns nothing {2}1\/2 failed: 1 at test\/deadline-retry\.case\.ts:7; 1 hung$/u),
    ]);
  }, 120_000);

  it('keeps verdicts from an exhausted describe retry and from a setup failure Jest does not retry', async () => {
    const answer = rowsOf(await proves('test/deadline-describe.case.ts', 'src/ready.ts'));

    expect(answer.filter((row) => row.includes('function ready'))).toEqual([
      expect.stringMatching(/function ready {2}returns nothing {2}2\/3 failed: 1 at test\/deadline-describe\.case\.ts:15, 1 at test\/deadline-describe\.case\.ts:9; 1 hung$/u),
    ]);
  }, 120_000);

  it('does not judge two tests of one name that each ran to its end, since Jest\'s report does not say which of them failed', async () => {
    const answer = rowsOf(await proves('test/twice.case.ts', 'src/greet.ts'));

    expect(answer.filter((row) => row.includes('function greet'))).toEqual(['  src/greet.ts:1-3  function greet  returns nothing  0/1 failed; 1 not judged']);
  }, 120_000);
});

describe.each(['jest.projects.config.mjs', 'jest.unnamed.config.mjs'])('variance proves under two Jest projects, configured by %s', (config) => {
  const { proves, rowsOf } = recorded(config);

  it('counts a test whose body stopped as failed, and judges none that ran to its end in both', async () => {
    const answer = rowsOf(await proves('test/greet.case.ts', 'src/greet.ts'));

    expect(answer.filter((row) => row.includes('function greet'))).toEqual([
      expect.stringMatching(/^ {2}src\/greet\.ts:1-3 {2}function greet {2}returns nothing {2}1\/4 failed.*; 3 not judged$/u),
    ]);
  }, 120_000);

  it('does not judge a test that passed in one project and never started in the other', async () => {
    const answer = rowsOf(await proves('test/set-up.case.ts', 'src/set-up.ts'));

    expect(answer.filter((row) => row.includes('function setUp'))).toEqual(['  src/set-up.ts:1  function setUp  returns nothing  0/1 failed; 1 not judged']);
  }, 120_000);
});
