import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { run } from './ask-packages.fixture.js';
import { recorded, records, snapshot, SOURCES, useProvesEnvironment } from './proves.fixture.js';

/** `variance proves`, through the command a person types, over a recorded test and a command that runs it. */

useProvesEnvironment();

describe('variance proves', () => {
  it('names the regions the test survived broken, and the ones it noticed, leaving the checkout and the record as they were', async () => {
    const root = await recorded();
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n')).toEqual([
      'test/total.check.mjs  adds',
      '',
      'Survived, the test passed with the region broken:',
      '  src/log.mjs:1-3  function log  returns nothing',
      '',
      'Noticed, the test failed with the region broken:',
      '  src/total.mjs:1-3  function total  returns nothing',
      '',
      'A survivor is an assertion that does not read the region or reads it and accepts what its break gives, or a break that changes nothing the test can observe, such as code its break is equivalent to: this run cannot tell which.',
      '',
    ]);
    expect(snapshot(root)).toEqual(before);
  });

  it('asked for a source file, names for each region how many of the file\'s tests noticed its break, in one run per region', async () => {
    const root = await recorded();
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--source', 'src/log.mjs', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n').map((line) => line.replace(/ in [\d.]+ s$/, ' in N s'))).toEqual([
      'src/log.mjs  1 test, 1 region, 1 run in N s',
      '',
      '  src/log.mjs:1-3  function log  returns nothing  0/1 noticed; survived: adds',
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

  it('refuses --name together with --source, which ask one test and every test', async () => {
    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--source', 'src/log.mjs', '--', 'true']);

    expect([answered.code, answered.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('--name or --source')]);
  });

  it('breaks a region where it stands now, in a file edited since the recording', async () => {
    const root = await recorded();
    writeFileSync(join(root, 'src/total.mjs'), `// written since\n\n${SOURCES['src/total.mjs']}`);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Noticed, the test failed with the region broken:\n  src/total.mjs:3-5  function total  returns nothing\n');
  });

  it('leaves unbroken a region whose source changed since the recording, which the record says nothing about', async () => {
    const root = await recorded();
    writeFileSync(join(root, 'src/total.mjs'), SOURCES['src/total.mjs']!.replace('a + b', 'b + a'));

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('Noticed');
    expect(answered.out).toContain('Not broken:\n  src/total.mjs:1-3  function total  its source changed since the recording, so the record says nothing about it as it is now\n');
  });

  it('skips a branch and a continuation the test entered, and names the branch it does not assert', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/sign.check.mjs', '--name', 'signs', '--', ...records('signs', 'test/sign.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Survived, the test passed with the region broken:\n  src/sign.mjs:2-4');
    expect(answered.out).toMatch(/Noticed, the test failed with the region broken:\n {2}src\/sign\.mjs:1-6 [^\n]*returns nothing\n {2}src\/sign\.mjs:5 [^\n]*skipped\n/);
  });

  it('tells apart two regions the walk names alike by what each holds', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/both.check.mjs', '--name', 'maps both', '--', ...records('maps both', 'test/both.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toMatch(/Survived, the test passed with the region broken:\n {2}src\/both\.mjs:3 [^\n]*returns nothing\n\n/);
    expect(answered.out).toMatch(/Noticed, the test failed with the region broken:\n(?: {2}[^\n]*\n)*? {2}src\/both\.mjs:2 [^\n]*returns nothing\n/);
    expect(answered.out).not.toContain('Not broken');
  });

  it('stops a break the test is still running at its deadline, and names it hung', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/wait.check.mjs', '--name', 'waits', '--', ...records('waits', 'test/wait.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n').slice(0, 5)).toEqual([
      'test/wait.check.mjs  waits',
      '',
      'Hung, the test was still running at its deadline with the region broken, and was stopped:',
      '  src/ready.mjs:1-3  function ready  returns nothing',
      '',
    ]);
  });

  it('names a break still running at its deadline that read no broken file as not broken, not hung', async () => {
    await recorded();
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-stall-')), 'ran');

    const answered = await run(['proves', '--file', 'test/stall.check.mjs', '--name', 'stalls', '--', ...records('stalls', 'test/stall.check.mjs', { args: [marker] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('Hung');
    expect(answered.out).toContain('Not broken:\n  src/ready.mjs:1-3  function ready  no process the command started read the file, so the break was not run\n');
  });

  it('names a break whose run enters only the other of two regions the walk names alike as not reached, not as a survivor', async () => {
    await recorded();
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-pair-')), 'ran');

    const answered = await run(['proves', '--file', 'test/pair.check.mjs', '--name', 'pairs', '--', ...records('pairs', 'test/pair.check.mjs', { args: [marker] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toMatch(/Not reached, [^\n]*\n {2}src\/pair\.mjs:2 [^\n]*returns nothing\n/);
    expect(answered.out).not.toMatch(/Survived[^\n]*\n(?: {2}[^\n]*\n)*? {2}src\/pair\.mjs:2 /);
  });

  it('leaves unbroken a region whose break is the form a callback the walk names alike already holds, which the record cannot tell apart', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/mirror.check.mjs', '--name', 'mirrors', '--', ...records('mirrors', 'test/mirror.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('src/mirror.mjs:3  function mirror/map.arg0  another region the walk names alike already holds the broken form, so which of the two a run enters cannot be told\n');
    expect(answered.out).not.toMatch(/(?:Survived|Not reached)[^\n]*\n(?: {2}[^\n]*\n)*? {2}src\/mirror\.mjs:3 /);
  });

  it('leaves unbroken a region no row of the file as it is now carries', async () => {
    await recorded({ 'src/both.mjs': 'export function both(xs) {\n  const up = [xs[0] + 1];\n  const down = xs.filter(() => true);\n  return up[0] + down.length;\n}\n' });

    const answered = await run(['proves', '--file', 'test/both.check.mjs', '--name', 'maps both', '--', ...records('maps both', 'test/both.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('  src/both.mjs:2  function both/map.arg0  no region the file is cut into now is the one the record holds\n');
    expect(answered.out).toContain('  src/both.mjs:3  function both/map.arg0  no region the file is cut into now is the one the record holds\n');
  });

  it('leaves unbroken a region in a file the checkout no longer holds', async () => {
    const root = await recorded({ 'test/calls.check.mjs': "import { total } from '../src/total.mjs';\ntotal(2, 3);\n" });
    rmSync(join(root, 'src/log.mjs'));

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/calls.check.mjs', { file: 'test/total.check.mjs' })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Survived, the test passed with the region broken:\n  src/total.mjs:1-3  function total  returns nothing\n');
    expect(answered.out).toContain('Not broken:\n  src/log.mjs:1-3  function log  the checkout no longer holds the file, or the instrumenter does not cut it\n');
  });

  it('leaves unbroken a function with nothing in it to break', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/noop.check.mjs', '--name', 'calls noop', '--', ...records('calls noop', 'test/noop.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Not broken:\n  src/noop.mjs:1  function noop  it is empty already, so breaking it changes nothing\n');
  });

  it('leaves unbroken two regions alike in name and in what they hold, which the record cannot tell apart', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/twin.check.mjs', '--name', 'twins', '--', ...records('twins', 'test/twin.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Noticed, the test failed with the region broken:\n  src/twin.mjs:1-3  function twin  returns nothing\n\nNot broken:\n  src/twin.mjs:2  function twin/map.arg0  more than one region of the file is the one the record holds, so which to break cannot be told\n');
  });

  it('refuses a test the record does not hold', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'no such test', '--', process.execPath, 'test/total.check.mjs']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.out).toBe('');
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

  it('breaks no more than its cap of regions, and counts the ones past it', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/many.check.mjs', '--name', 'calls', '--', ...records('calls', 'test/many.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('  src/many.mjs:20  function f19  returns nothing\n\nNot broken:\n  1 more region the test entered was not tried: one ask breaks at most 20, fewest other tests first\n');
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
    expect(answered.err).toContain('the test stops with nothing broken');
  });

  it('refuses a command that leaves no record of how the test ended, whatever it exits', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', process.execPath, 'test/total.check.mjs']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('leaves no record of how the test ended');
  });

  it('refuses a command that runs another test of the file, one whose name only contains the asked name', async () => {
    await recorded();

    // `adds again` is a different test of the file, and its name holds `adds`: the record of its run is not the answer for `adds`.
    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds again', 'test/total.check.mjs', { file: 'test/total.check.mjs' })]);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('leaves no record of how the test ended');
  });

  it('judges each break by the record of its own run, not by the command exit code', async () => {
    await recorded();

    // The command exits 1 whatever happened: every break is judged by what its record says.
    const failing = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs', { exit: 1 })]);
    // And exits 0 whatever happened.
    const passing = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs', { exit: 0 })]);

    for (const answered of [failing, passing]) {
      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('Survived, the test passed with the region broken:\n  src/log.mjs:1-3  function log  returns nothing\n');
      expect(answered.out).toContain('Noticed, the test failed with the region broken:\n  src/total.mjs:1-3  function total  returns nothing\n');
    }
  });

  it('names a break the test passed without its run entering the region as not reached, not as a survivor', async () => {
    await recorded({ 'test/idle.check.mjs': "import { existsSync, writeFileSync } from 'node:fs';\nimport { total } from '../src/total.mjs';\nif (!existsSync(process.argv[2])) {\n  writeFileSync(process.argv[2], '');\n  total(2, 3);\n}\n" });
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-idle-')), 'ran');

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/idle.check.mjs', { file: 'test/total.check.mjs', args: [marker] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('Survived');
    expect(answered.out).toContain('Not reached, the test passed with the region broken, and its run never entered the region:\n  src/total.mjs:1-3  function total  returns nothing\n');
  });

  it('names a break whose run left no record as not judged, and does not guess from the exit code', async () => {
    await recorded();
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-once-')), 'ran');

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs', { once: marker })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('Survived');
    expect(answered.out).not.toContain('Noticed');
    expect(answered.out).toContain('Not judged, the run left no record of how the test ended:\n  src/log.mjs:1-3  function log  the command exited 0\n');
  });
});
