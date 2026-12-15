import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { testsRan } from '@variance-authority/sense';
import { encodeAsSetExecutionIndex, recordOfCases, testCoverageFile } from '@variance-authority/sense/test-selection';
import { describe, expect, it } from 'vitest';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { run } from './ask-packages.fixture.js';
import { recorded, records, snapshot, SOURCES, useProvesEnvironment } from './proves.fixture.js';

/** `variance proves`, through the command a person types, over a recorded test and a command that runs it. */

useProvesEnvironment();

function caseOnlyUnit(root: string, name = 'adds'): void {
  const index = encodeAsSetExecutionIndex({ tests: [{ id: 'a', file: 'test/total.check.mjs', name }], modules: [] });
  writeFileSync(testCoverageFile(root, { suite: 'unit' }), recordOfCases({ index }));
}

describe('variance proves', () => {
  it('names the regions the test survived broken, and the test once below them by its file and name, and the ones failed when the test stops with no error to name, leaving the checkout and the record as they were', async () => {
    const root = await recorded();
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n').map((line) => line.replace(/ in [\d.]+ s$/, ' in N s'))).toEqual([
      'test/total.check.mjs  adds  1 test, 2 regions, 2 runs in N s',
      '',
      '  src/log.mjs:1-3  function log  returns nothing  0/1 failed; survived: adds',
      '  src/total.mjs:1-3  function total  returns nothing  1/1 failed',
      '  1 fine break not tried: the runner repeats no case in place, the only run a fine break gets',
      '',
      'Tests that survived a break, each with how many of the breaks that judged it it survived:',
      '  1/2  test/total.check.mjs  adds',
      '',
      'A survivor is an assertion that does not read the region or reads it and accepts what its break gives, or a break that changes nothing the test can observe, such as code its break is equivalent to: this run cannot tell which.',
      '',
    ]);
    expect(snapshot(root)).toEqual(before);
  });

  it('reads a test that stops under the break of a whole region failed, never proven, at the assertion it stopped at, in the asked test file or in a helper', async () => {
    const asserts = "import assert from 'node:assert';\nimport { log } from '../src/log.mjs';\nimport { total } from '../src/total.mjs';\nlog('adding');\nassert.strictEqual(total(2, 3), 5);\n";
    await recorded({ 'test/total.check.mjs': asserts });
    const own = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);
    await recorded({ 'test/asserts.check.mjs': asserts });
    const helper = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/asserts.check.mjs', { file: 'test/total.check.mjs' })]);

    expect([own.code, own.err, helper.code, helper.err]).toEqual([EXIT_CLEAN, '', EXIT_CLEAN, '']);
    expect(own.out.split('\n').slice(2, 4)).toEqual([
      '  src/log.mjs:1-3  function log  returns nothing  0/1 failed; survived: adds',
      '  src/total.mjs:1-3  function total  returns nothing  1/1 failed: 1 at test/total.check.mjs:5',
    ]);
    expect(helper.out.split('\n').slice(2, 4)).toEqual([
      '  src/log.mjs:1-3  function log  returns nothing  0/1 failed; survived: adds',
      '  src/total.mjs:1-3  function total  returns nothing  1/1 failed: 1 at test/asserts.check.mjs:5',
    ]);
  });

  it('asked for a source file, names for each break of its regions how many of the file\'s tests failed under it, in one run per break', async () => {
    const root = await recorded();
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--source', 'src/log.mjs', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n').map((line) => line.replace(/ in [\d.]+ s$/, ' in N s'))).toEqual([
      'test/total.check.mjs  in src/log.mjs  1 test, 1 region, 1 run in N s',
      '',
      '  src/log.mjs:1-3  function log  returns nothing  0/1 failed; survived: adds',
      '  1 fine break not tried: the runner repeats no case in place, the only run a fine break gets',
      '',
      'Tests that survived a break, each with how many of the breaks that judged it it survived:',
      '  1/1  test/total.check.mjs  adds',
      '',
      'A survivor is an assertion that does not read the region or reads it and accepts what its break gives, or a break that changes nothing the test can observe, such as code its break is equivalent to: this run cannot tell which.',
      '',
    ]);
    expect(snapshot(root)).toEqual(before);
  });

  it('refuses a source file when the unbroken command leaves no record of how the tests ended, instead of running a break', async () => {
    const root = await recorded();
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--source', 'src/log.mjs', '--', 'true']);

    expect([answered.code, answered.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('no test of test/total.check.mjs ends with nothing broken')]);
    expect(snapshot(root)).toEqual(before);
  });

  it('asked for one test and one source file, breaks only the regions of that file the test entered', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--source', 'src/total.mjs', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n').slice(0, 3).map((line) => line.replace(/ in [\d.]+ s$/, ' in N s'))).toEqual([
      'test/total.check.mjs  adds  in src/total.mjs  1 test, 1 region, 1 run in N s',
      '',
      '  src/total.mjs:1-3  function total  returns nothing  1/1 failed',
    ]);
  });

  it('breaks a region where it stands now, in a file edited since the recording', async () => {
    const root = await recorded();
    writeFileSync(join(root, 'src/total.mjs'), `// written since\n\n${SOURCES['src/total.mjs']}`);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('\n  src/total.mjs:3-5  function total  returns nothing  1/1 failed\n');
  });

  it('leaves unbroken a region whose source changed since the recording, which the record says nothing about', async () => {
    const root = await recorded();
    writeFileSync(join(root, 'src/total.mjs'), SOURCES['src/total.mjs']!.replace('a + b', 'b + a'));

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toMatch(/src\/total\.mjs[^\n]* verified/);
    expect(answered.out).toContain('\n  src/total.mjs:1-3  function total  not broken: its source changed since the recording, so the record says nothing about it as it is now\n');
  });

  it('breaks a function and a branch both ways, each row named by its break, and names the break of the branch the test does not assert', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/sign.check.mjs', '--name', 'signs', '--', ...records('signs', 'test/sign.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n').slice(2, 7)).toEqual([
      '  src/sign.mjs:2-4  branch in sign  skipped  0/1 failed; survived: signs',
      '  src/sign.mjs:2-4  branch in sign  always taken  1/1 failed',
      '  src/sign.mjs:1-6  function sign  returns nothing  1/1 failed',
      '  src/sign.mjs:5  continuation in sign  skipped  1/1 failed',
      '  5 fine breaks not tried: the runner repeats no case in place, the only run a fine break gets',
    ]);
  });

  it('vouches for no survivor when a test still passes with a file it entered made to throw where it entered it, and judges the breaks all the same', async () => {
    await recorded({ 'test/swallow.check.mjs': "try {\n  (await import('../src/log.mjs')).log('adding');\n  (await import('../src/total.mjs')).total(2, 3);\n} catch {}\n" });

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/swallow.check.mjs', { file: 'test/total.check.mjs' })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('\nThe canary said nothing, so no survivor is vouched for: with src/log.mjs, src/total.mjs made to throw where they entered them, adds still ended without stopping.\n');
  });

  it('tells apart two regions the walk names alike by what each holds', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/both.check.mjs', '--name', 'maps both', '--', ...records('maps both', 'test/both.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toMatch(/\n {2}src\/both\.mjs:3 [^\n]*returns nothing {2}0\/1 failed; survived: maps both\n/);
    expect(answered.out).toMatch(/\n {2}src\/both\.mjs:2 [^\n]*returns nothing {2}1\/1 failed\n/);
    expect(answered.out).not.toContain('not broken');
  });

  it('stops a break the test is still running at its deadline, and names it hung', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/wait.check.mjs', '--name', 'waits', '--', ...records('waits', 'test/wait.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('\n  src/ready.mjs:1-3  function ready  returns nothing  0/1 failed; 1 hung\n');
  });

  it('names a break still running at its deadline that read no broken file as not broken, not hung', async () => {
    await recorded();
    const runs = mkdtempSync(join(tmpdir(), 'va-proves-stall-'));

    // The run with nothing broken and the canary read `ready`; the break's run after them stalls.
    const answered = await run(['proves', '--file', 'test/stall.check.mjs', '--name', 'stalls', '--', ...records('stalls', 'test/stall.check.mjs', { args: [runs, '2'] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('hung');
    expect(answered.out).toContain('\n  src/ready.mjs:1-3  function ready  returns nothing  not broken: no process the command started read the file, so the break was not run\n');
  });

  it('names a break whose run enters only the other of two regions the walk names alike as not reached, not as a survivor', async () => {
    await recorded();
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-pair-')), 'ran');

    const answered = await run(['proves', '--file', 'test/pair.check.mjs', '--name', 'pairs', '--', ...records('pairs', 'test/pair.check.mjs', { args: [marker] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toMatch(/\n {2}src\/pair\.mjs:2 [^\n]*returns nothing {2}0\/1 failed; 1 not reached\n/);
  });

  it('leaves unbroken a region whose break is the form a callback the walk names alike already holds, which the record cannot tell apart', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/mirror.check.mjs', '--name', 'mirrors', '--', ...records('mirrors', 'test/mirror.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('\n  src/mirror.mjs:3  function mirror/map.arg0  returns nothing  not broken: another region the walk names alike already holds the broken form, so which of the two a run enters cannot be told\n');
  });

  it('leaves unbroken a region no row of the file as it is now carries', async () => {
    await recorded({ 'src/both.mjs': 'export function both(xs) {\n  const up = [xs[0] + 1];\n  const down = xs.filter(() => true);\n  return up[0] + down.length;\n}\n' });

    const answered = await run(['proves', '--file', 'test/both.check.mjs', '--name', 'maps both', '--', ...records('maps both', 'test/both.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('  src/both.mjs:2  function both/map.arg0  not broken: no region the file is cut into now is the one the record holds\n');
    expect(answered.out).toContain('  src/both.mjs:3  function both/map.arg0  not broken: no region the file is cut into now is the one the record holds\n');
  });

  it('leaves unbroken a region in a file the checkout no longer holds', async () => {
    const root = await recorded({ 'test/calls.check.mjs': "import { total } from '../src/total.mjs';\ntotal(2, 3);\n" });
    rmSync(join(root, 'src/log.mjs'));

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/calls.check.mjs', { file: 'test/total.check.mjs' })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('\n  src/total.mjs:1-3  function total  returns nothing  0/1 failed; survived: adds\n');
    expect(answered.out).toContain('\n  src/log.mjs:1-3  function log  not broken: the checkout no longer holds the file, or the instrumenter does not cut it\n');
  });

  it('leaves unbroken a function with nothing in it to break', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/noop.check.mjs', '--name', 'calls noop', '--', ...records('calls noop', 'test/noop.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('\n  src/noop.mjs:1  function noop  returns nothing  not broken: it is empty already, so breaking it changes nothing\n');
  });

  it('leaves unbroken two regions alike in name and in what they hold, which the record cannot tell apart', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/twin.check.mjs', '--name', 'twins', '--', ...records('twins', 'test/twin.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('\n  src/twin.mjs:1-3  function twin  returns nothing  1/1 failed\n');
    expect(answered.out).toContain('\n  src/twin.mjs:2  function twin/map.arg0  not broken: more than one region of the file is the one the record holds, so which to break cannot be told\n');
  });

  it('refuses a test the record does not hold', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'no such test', '--', process.execPath, 'test/total.check.mjs']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.out).toBe('');
  });

  it.each([false, true])('refuses to choose between suites holding the same case (explicit name: %s)', async (named) => {
    await recorded({}, ['one', 'two']);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', ...(named ? ['--name', 'adds'] : []), '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.out]).toEqual([EXIT_OPERATOR, '']);
    expect(answered.err).toContain(named ? 'more than one suite recorded the test' : 'no test of test/total.check.mjs can be asked: adds: more than one suite recorded the test');
  });

  it.each([false, true])('judges a recorded break and names an unreadable sibling suite (sibling re-recorded: %s)', async (rerecorded) => {
    const root = await recorded({}, ['integration', 'unit']);
    caseOnlyUnit(root);
    const before = snapshot(root);
    const args = rerecorded ? ['--case-only-suite', 'unit'] : [];
    const command = records('adds', 'test/total.check.mjs', { suite: 'integration', args });

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--source', 'src/total.mjs', '--', ...command]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('1 test, 1 region');
    expect(answered.out).toContain('function total  returns nothing  1/1 failed');
    expect(answered.out).toContain('  unit: the recording at');
    expect(answered.out).toContain('the run that wrote it instrumented no module');
    expect(snapshot(root)).toEqual(before);
  });

  it.each([['adds', 'integration', 'adds'], ['ds ag', 'browser', 'adds again']])('judges %s beside a similarly named case and an unreadable sibling suite', async (query, suite, name) => {
    const root = await recorded({}, ['integration', 'browser', 'unit']);
    caseOnlyUnit(root);
    const file = 'test/total.check.mjs';
    const [node, ...recordSimilar] = records('adds again', file, { suite: 'browser' });
    await promisify(execFile)(node!, recordSimilar, { cwd: root });

    const answer = await run(['proves', '--file', file, '--name', query, '--source', 'src/total.mjs', '--', ...records(name, file, { suite })]);

    expect([answer.code, answer.err]).toEqual([EXIT_CLEAN, '']);
    expect(answer.out).toContain('function total  returns nothing  1/1 failed');
    expect(answer.out).toContain('  unit: the recording at');
  });

  it('explains why there is no verdict when every suite has unreadable coverage', async () => {
    const root = await recorded({}, ['unit']);
    caseOnlyUnit(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', 'true']);

    expect([answered.code, answered.out]).toEqual([EXIT_OPERATOR, '']);
    expect(answered.err).toContain('`proves`:');
    expect(answered.err).toContain('unit: the recording at');
    expect(answered.err).toContain('the run that wrote it instrumented no module');
  });

  it.each([['--source', 'src/ready.mjs'], ['--function', 'missing']])('names the unreadable suite when the readable suite has no matching %s', async (flag, scope) => {
    const root = await recorded({}, ['integration', 'unit']);
    caseOnlyUnit(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', flag, scope, '--', 'true']);

    expect([answered.code, answered.out]).toEqual([EXIT_OPERATOR, '']);
    expect(answered.err).toContain('readable coverage');
    expect(answered.err).toContain('unit: the recording at');
  });

  it('keeps test reach refusals outside break planning', async () => {
    const root = await recorded({}, ['integration', 'unit']);
    caseOnlyUnit(root);

    expect(() => testsRan(root, 'test/total.check.mjs', 'adds')).toThrow('the run that wrote it instrumented no module');
  });

  it('keeps a similar name with unreadable coverage out of a readable case verdict', async () => {
    const root = await recorded({}, ['integration', 'unit']);
    caseOnlyUnit(root, 'add');

    const whole = await run(['proves', '--file', 'test/total.check.mjs', '--source', 'src/total.mjs', '--', ...records('adds', 'test/total.check.mjs', { suite: 'integration' })]);
    expect([whole.code, whole.err]).toEqual([EXIT_CLEAN, '']);
    expect(whole.out).toContain('function total  returns nothing  1/1 failed');
    expect(whole.out).toContain('  add: no readable suite record names the test');
  });

  it.each(['adds again', 'look'])('refuses the exact requested name when only the unreadable suite records it (readable sibling: %s)', async (other) => {
    const root = await recorded({}, ['integration', 'browser', 'unit']);
    caseOnlyUnit(root, 'add');
    await promisify(execFile)(process.execPath, records(other, 'test/total.check.mjs', { suite: 'browser' }).slice(1), { cwd: root });
    const named = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'add', '--source', 'src/total.mjs', '--', ...records('adds', 'test/total.check.mjs', { suite: 'integration' })]);
    expect([named.code, named.out]).toEqual([EXIT_OPERATOR, '']);
    expect(named.err).toContain('no readable suite record names the test');
    expect(named.err).toContain('unit: the recording at');
  });

  it('refuses an ask that names no test file, and one that names no command', async () => {
    await recorded();

    const noFile = await run(['proves', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);
    const noCommand = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds']);

    expect([noFile.code, noFile.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('`proves` needs --file')]);
    expect([noCommand.code, noCommand.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('`proves` needs a command that runs the test')]);
  });

  it('refuses a command that cannot be started', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', 'no-such-command-for-proves']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('`no-such-command-for-proves` could not be started: no such command');
  });

  it('runs no more than its cap of breaks, and counts the ones past it', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/many.check.mjs', '--name', 'calls', '--', ...records('calls', 'test/many.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('  src/many.mjs:20  function f19  returns nothing  0/1 failed; survived: calls\n  1 more break not tried: one ask gives at most 20 a run of their own, fewest other tests first\n  21 fine breaks not tried: the runner repeats no case in place, the only run a fine break gets\n');
  });

  it('refuses a checkout whose configuration names a cache root, which the runs would record into', async () => {
    const root = await recorded({ 'variance.config.json': JSON.stringify({ cacheRoot: '.variance/cache' }) });
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('names a cache root');
    expect(snapshot(root)).toEqual(before);
  });

  it('refuses a command whose test stops with nothing broken, by what its record says', async () => {
    await recorded({ 'test/broken.check.mjs': 'process.exit(1);\n' });

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/broken.check.mjs', { file: 'test/total.check.mjs' })]);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('adds: it stops with nothing broken');
  });

  it('refuses a command that leaves no record of how the test ended, whatever it exits', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', process.execPath, 'test/total.check.mjs']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('adds: the command leaves no record of how it ended');
  });

  it('refuses a command that runs another test of the file, one whose name only contains the asked name', async () => {
    await recorded();

    // `adds again` is a different test of the file, and its name holds `adds`: the record of its run is not the answer for `adds`.
    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds again', 'test/total.check.mjs', { file: 'test/total.check.mjs' })]);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('adds: the command leaves no record of how it ended');
  });

  it('judges each break by the record of its own run, not by the command exit code', async () => {
    await recorded();

    // The command exits 1 whatever happened: every break is judged by what its record says.
    const failing = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs', { exit: 1 })]);
    // And exits 0 whatever happened.
    const passing = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs', { exit: 0 })]);

    for (const answered of [failing, passing]) {
      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('\n  src/log.mjs:1-3  function log  returns nothing  0/1 failed; survived: adds\n');
      expect(answered.out).toContain('\n  src/total.mjs:1-3  function total  returns nothing  1/1 failed\n');
    }
  });

  it('names a break the test passed without its run entering the region as not reached, not as a survivor', async () => {
    await recorded({ 'test/idle.check.mjs': "import { existsSync, writeFileSync } from 'node:fs';\nimport { total } from '../src/total.mjs';\nif (!existsSync(process.argv[2])) {\n  writeFileSync(process.argv[2], '');\n  total(2, 3);\n}\n" });
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-idle-')), 'ran');

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/idle.check.mjs', { file: 'test/total.check.mjs', args: [marker] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('survived');
    expect(answered.out).toContain('\n  src/total.mjs:1-3  function total  returns nothing  0/1 failed; 1 not reached\n');
  });

  it('names a break whose run left no record as not judged, and a canary whose run left none as saying nothing, and does not guess from the exit code', async () => {
    await recorded();
    // The unbroken runs record, and a broken one leaves no record.
    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--source', 'src/log.mjs', '--', ...records('adds', 'test/total.check.mjs', { unbrokenOnly: true })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('survived');
    expect(answered.out).toContain('\n  src/log.mjs:1-3  function log  returns nothing  0/1 failed; 1 not judged\n');
    expect(answered.out).toContain('\nThe canary said nothing, so no survivor is vouched for: its run left no record of how adds ended.\n');
  });

  it('runs the command one run at a time where the unbroken runs collide on a fixed port and one alone does not, and judges every break', async () => {
    // A free port, then a check that holds it as a web server does while its test runs, and stops when another run holds it.
    const port = await new Promise<number>((done) => {
      const probe = createServer().listen(0, () => {
        const { port: free } = probe.address() as { port: number };
        probe.close(() => done(free));
      });
    });
    const server = `import { createServer } from 'node:net';\nconst server = createServer().once('error', () => process.exit(1)).listen(${port}, () => setTimeout(() => server.close(), 500));\nawait new Promise((done) => server.once('close', done));\n`;
    await recorded({ 'test/server.check.mjs': `${server}await import('./total.check.mjs');\n` });

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/server.check.mjs', { file: 'test/total.check.mjs' })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('src/log.mjs:1-3  function log  returns nothing  0/1 failed; survived: adds');
    expect(answered.out).toContain('src/total.mjs:1-3  function total  returns nothing  1/1 failed');
  });

  it('runs the command one run at a time where the unbroken runs build into one shared folder, and judges every break', async () => {
    // A check that builds into a folder of the checkout as a web server's build does, and stops when another run's build is there.
    const build = "import { rmSync, writeFileSync } from 'node:fs';\ntry {\n  writeFileSync('build.out', 'built', { flag: 'wx' });\n} catch {\n  process.exit(1);\n}\nawait new Promise((done) => setTimeout(done, 500));\nrmSync('build.out');\n";
    await recorded({ 'test/build.check.mjs': `${build}await import('./total.check.mjs');\n` });

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/build.check.mjs', { file: 'test/total.check.mjs' })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('src/log.mjs:1-3  function log  returns nothing  0/1 failed; survived: adds');
    expect(answered.out).toContain('src/total.mjs:1-3  function total  returns nothing  1/1 failed');
  });

  it('keeps running the command several runs at once where they do not collide', async () => {
    const runs = mkdtempSync(join(tmpdir(), 'va-proves-width-'));
    // Each run marks itself, waits, notes how many marks stand, and takes its own away: runs at once see each other. The run that repeats cases, which its plan names, starts beside the others whatever the width, and makes no mark.
    const width = `import { appendFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';\nimport { join } from 'node:path';\nconst marks = ${JSON.stringify(join(runs, 'marks'))};\nif (process.env.VARIANCE_AUTHORITY_BREAKS === undefined) {\n  writeFileSync(join(marks, String(process.pid)), '');\n  await new Promise((done) => setTimeout(done, 500));\n  appendFileSync(${JSON.stringify(join(runs, 'seen.log'))}, readdirSync(marks).length + '\\n');\n  rmSync(join(marks, String(process.pid)));\n}\n`;
    mkdirSync(join(runs, 'marks'));
    await recorded({ 'test/width.check.mjs': `${width}await import('./total.check.mjs');\n` });

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/width.check.mjs', { file: 'test/total.check.mjs' })]);

    expect(answered.code).toBe(EXIT_CLEAN);
    // The unbroken runs, and the breaks' runs, started together.
    expect(Math.max(...readFileSync(join(runs, 'seen.log'), 'utf8').trim().split('\n').map(Number))).toBeGreaterThan(1);
  });

  it('prints the answer alone, none of what the runs of the command print, which it reads nothing of', async () => {
    const said = "import { log } from '../src/log.mjs';\nimport { total } from '../src/total.mjs';\nconsole.log('the check ran');\nconsole.error('the check ran');\nlog('adding');\nif (total(2, 3) !== 5) process.exit(1);\n";
    const root = await recorded({ 'test/total.check.mjs': said });
    const bin = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));

    // As a person types it, in a process of its own: each run's streams are this process's, never the test's.
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [bin, 'proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')], { cwd: root });

    expect(stdout).toContain('\n  src/total.mjs:1-3  function total  returns nothing  1/1 failed\n');
    expect(`${stdout}${stderr}`).not.toContain('the check ran');
  });
});
