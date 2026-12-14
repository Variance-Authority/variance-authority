import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { run } from './ask-packages.fixture.js';
import { recorded, records, SOURCES, useProvesEnvironment } from './proves.fixture.js';

/** `variance proves --source`, one row for each region of a file. */

useProvesEnvironment();

describe('variance proves --source', () => {
    const asks = (file: string, source: string, command: readonly string[]) => run(['proves', '--file', file, '--source', source, '--', ...command]);

    it('names a row for each break of each region of the file, the entry first, with the tests that survived its break, the source spelled as the record spells it', async () => {
      await recorded();

      const answered = await asks('test/sign.check.mjs', './src/sign.mjs', records('signs', 'test/sign.check.mjs'));

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out.split('\n').slice(0, 7).map((line) => line.replace(/ in [\d.]+ s$/, ' in N s'))).toEqual([
        'test/sign.check.mjs  in src/sign.mjs  2 tests, 3 regions, 4 runs in N s',
        '',
        '  src/sign.mjs:2-4  branch in sign  skipped  0/1 failed; survived: signs',
        '  src/sign.mjs:2-4  branch in sign  always taken  1/1 failed',
        '  src/sign.mjs:1-6  function sign  returns nothing  1/1 failed',
        '  src/sign.mjs:5  continuation in sign  skipped  1/1 failed',
        '  5 fine breaks not tried: the runner repeats no case in place, the only run a fine break gets',
      ]);
    });

    it('asks a branch always taken of each test that reaches its condition, and a branch skipped of the tests that take it', async () => {
      await recorded();

      const answered = await asks('test/sign.check.mjs', 'src/sign.mjs', records('signs', 'test/sign.check.mjs', { also: [['skips', 'test/sign-skips.mjs']] }));

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      // `skips` never enters the branch, and an always taken one makes it return -1 where it asserts 1.
      expect(answered.out).toContain('  src/sign.mjs:2-4  branch in sign  skipped  0/1 failed; survived: signs\n');
      expect(answered.out).toContain('  src/sign.mjs:2-4  branch in sign  always taken  2/2 failed\n');
    });

    it('runs a test that stops only when its runs go at once one run at a time, rather than counting a collision as noticing a break', async () => {
      // The check holds a lock in the checkout while it runs: a second copy started meanwhile stops.
      const locked = "import { mkdirSync, rmdirSync } from 'node:fs';\nimport { sign } from '../src/sign.mjs';\ntry {\n  mkdirSync('lock');\n} catch {\n  process.exit(1);\n}\nAtomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);\nrmdirSync('lock');\nsign(-2);\nif (sign(5) !== 1) process.exit(1);\n";
      await recorded({ 'test/locked.check.mjs': locked });

      const answered = await asks('test/sign.check.mjs', 'src/sign.mjs', records('signs', 'test/locked.check.mjs', { file: 'test/sign.check.mjs' }));

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('  src/sign.mjs:1-6  function sign  returns nothing  1/1 failed\n');
      expect(answered.out).toContain('  src/sign.mjs:2-4  branch in sign  skipped  0/1 failed; survived: signs\n');
    });

    it('runs no more than its cap of breaks, and counts the ones past it', async () => {
      await recorded();

      const answered = await asks('test/many.check.mjs', 'src/many.mjs', records('calls', 'test/many.check.mjs'));

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('20 runs');
      expect(answered.out).toContain('1 more break not tried: one ask gives at most 20 a run of their own, fewest other tests first\n');
    });

    it('breaks only the function it is asked about, and spends its cap on that function alone, though a whole-file ask runs out of cap before it reaches it', async () => {
      await recorded();
      const command = records('calls', 'test/many.check.mjs');

      const whole = await asks('test/many.check.mjs', 'src/many.mjs', command);
      const named = await run(['proves', '--file', 'test/many.check.mjs', '--source', 'src/many.mjs', '--function', 'f20', '--', ...command]);

      expect(whole.out).not.toContain('function f20');
      expect([named.code, named.err]).toEqual([EXIT_CLEAN, '']);
      expect(named.out).toContain('  src/many.mjs:21  function f20  returns nothing  0/1 failed; survived: calls\n');
      expect(named.out).not.toContain('function f00');
      expect(named.out).not.toContain('more break');
    });

    it('refuses a function no region the test entered carries, naming the functions it did', async () => {
      await recorded();

      const answered = await run(['proves', '--file', 'test/total.check.mjs', '--function', 'nothing', '--', ...records('adds', 'test/total.check.mjs')]);

      expect([answered.code, answered.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('`nothing` is not a function or scope of a region a test of test/total.check.mjs entered. It has log, total.')]);
    });

    it('refuses a source file no test of the file entered, a test file the record does not hold, and either outside the checkout', async () => {
      await recorded();

      const unentered = await asks('test/total.check.mjs', 'src/ready.mjs', records('adds', 'test/total.check.mjs'));
      const unrecorded = await asks('test/nothing.check.mjs', 'src/log.mjs', records('adds', 'test/total.check.mjs'));
      const sourceOutside = await asks('test/total.check.mjs', '../src/log.mjs', records('adds', 'test/total.check.mjs'));
      const fileOutside = await run(['proves', '--file', '../test/total.check.mjs', '--', ...records('adds', 'test/total.check.mjs')]);

      for (const outside of [sourceOutside, fileOutside]) expect([outside.code, outside.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('is outside the checkout')]);

      expect([unentered.code, unentered.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('the recording holds no region of src/ready.mjs that a test of test/total.check.mjs entered')]);
      expect([unrecorded.code, unrecorded.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('the recording holds no test declared in test/nothing.check.mjs')]);
    });

    it('leaves unbroken a region whose source changed since the recording, and does not run it', async () => {
      const root = await recorded();
      writeFileSync(join(root, 'src/total.mjs'), SOURCES['src/total.mjs']!.replace('a + b', 'b + a'));

      const answered = await asks('test/total.check.mjs', 'src/total.mjs', records('adds', 'test/total.check.mjs'));

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('0 runs');
      expect(answered.out).toContain('not broken: its source changed since the recording, so the record says nothing about it as it is now');
    });

    it('leaves unbroken every region of a source file the checkout no longer holds, and does not run it', async () => {
      const root = await recorded();
      rmSync(join(root, 'src/log.mjs'));

      const answered = await asks('test/total.check.mjs', 'src/log.mjs', records('adds', 'test/total.check.mjs'));

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('0 runs');
      expect(answered.out).toContain('not broken: the checkout no longer holds the file, or the instrumenter does not cut it');
    });

    it('leaves unbroken a region whose broken run the command could not be started for', async () => {
      const root = await recorded();
      // A command that starts three times: the two unbroken runs at once and the canary start it, the third removes it, so no broken run can.
      const once = join(root, 'once.sh');
      writeFileSync(once, `#!/bin/sh\nmkdir -p "$0.runs"\nrun=1\nwhile ! mkdir "$0.runs/$run" 2>/dev/null; do run=$((run + 1)); done\nif [ "$run" -ge 3 ]; then rm -- "$0"; fi\nexec ${records('adds', 'test/total.check.mjs').map((part) => `'${part}'`).join(' ')}\n`);
      chmodSync(once, 0o755);

      const answered = await asks('test/total.check.mjs', 'src/total.mjs', [once]);

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('not broken: the command could not be started');
    });

    it('names a canary the command could not be started for as saying nothing, and still runs the breaks', async () => {
      const root = await recorded();
      // A command the two unbroken runs start, the second removing it, so the canary cannot.
      const twice = join(root, 'twice.sh');
      writeFileSync(twice, `#!/bin/sh\nmkdir -p "$0.runs"\nrun=1\nwhile ! mkdir "$0.runs/$run" 2>/dev/null; do run=$((run + 1)); done\nif [ "$run" -ge 2 ]; then rm -- "$0"; fi\nexec ${records('adds', 'test/total.check.mjs').map((part) => `'${part}'`).join(' ')}\n`);
      chmodSync(twice, 0o755);

      const answered = await asks('test/total.check.mjs', 'src/total.mjs', [twice]);

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('\nThe canary said nothing, so no survivor is vouched for: the command could not be started.\n');
    });

    it('names a region whose break the command was still running at its deadline as hung, and one whose file no process read as not broken', async () => {
      await recorded();
      const runs = mkdtempSync(join(tmpdir(), 'va-proves-stall-'));

      const hung = await asks('test/wait.check.mjs', 'src/ready.mjs', records('waits', 'test/wait.check.mjs'));
      // The run with nothing broken and the canary read `ready`; the break's run after them stalls.
      const unread = await asks('test/stall.check.mjs', 'src/ready.mjs', records('stalls', 'test/stall.check.mjs', { args: [runs, '2'] }));

      expect(hung.out).toContain('0/1 failed; 1 hung');
      expect(unread.out).toContain('not broken: no process the command started read the file, so the break was not run');
    });

    it('refuses a command that cannot be started, and a checkout whose configuration names a cache root', async () => {
      await recorded();
      const missing = await asks('test/total.check.mjs', 'src/log.mjs', ['no-such-command-for-proves']);
      await recorded({ 'variance.config.json': JSON.stringify({ cacheRoot: '.variance/cache' }) });
      const configured = await asks('test/total.check.mjs', 'src/log.mjs', records('adds', 'test/total.check.mjs'));

      expect([missing.code, missing.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('`no-such-command-for-proves` could not be started: no such command')]);
      expect([configured.code, configured.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('names a cache root')]);
    });

    it('counts every asked test, a test that entered no region of the file included', async () => {
      await recorded();
      const command = records('left', 'test/left.check.mjs', { file: 'test/halves.check.mjs', also: [['signs', 'test/sign.check.mjs']] });
      execFileSync(command[0]!, command.slice(1), { stdio: 'pipe' });

      const answered = await asks('test/halves.check.mjs', 'src/halves.mjs', command);

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out.split('\n')[0]).toMatch(/^test\/halves\.check\.mjs  in src\/halves\.mjs  2 tests, 1 region, /);
    });
});
