import { execFile } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { testsRan } from '@variance-authority/sense/journeys';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { recordOfCases } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { describe, expect, it } from 'vitest';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { run } from './ask-packages.fixture.js';
import { recorded, records, snapshot, useProvesEnvironment } from './proves.fixture.js';

/** `variance proves`, through the command a person types, refusing an ask it cannot answer: a test or a command the record cannot judge, or suites whose coverage it cannot read. */

useProvesEnvironment();

function caseOnlyUnit(root: string, name = 'adds'): void {
  const index = encodeAsSetExecutionIndex({ tests: [{ id: 'a', file: 'test/total.check.mjs', name }], modules: [] });
  writeFileSync(testCoverageFile(root, { suite: 'unit' }), recordOfCases({ index }));
}

describe('variance proves', () => {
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

});
