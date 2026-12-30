import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { main } from '../bin.js';
import { parseArgs } from '../parse.js';
import type { ParsedTrial } from '../trial-args.js';
import { git } from './review-fixture.js';
import { ownRecord } from './suite-record.js';
import { runTrial } from './trial.js';

async function project(config = '{"suites":{"unit":{"kind":"unit"}}}\n') {
  const cwd = await mkdtemp(join(tmpdir(), 'va-trial-run-'));
  git(cwd, ['init', '-q']);
  await writeFile(join(cwd, 'variance.config.json'), config);
  git(cwd, ['add', '-A']);
  git(cwd, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'first']);
  /** Runs `trial run` over a command that writes what it saw of the variable and exits as told. */
  const run = async (env: NodeJS.ProcessEnv, code = 0, asked: readonly string[] = ['--suite', 'unit']) => {
    let said = '';
    const seen = join(cwd, '..', `${basename(cwd)}-seen`);
    const outputs = `${seen}-output`;
    await writeFile(outputs, '');
    const child = `require('node:fs').writeFileSync(process.argv[1], 'since ' + (process.env.VARIANCE_AUTHORITY_SINCE ?? 'unset')); process.exit(${code})`;
    const parsed = parseArgs(['trial', 'run', ...asked, '--', process.execPath, '-e', child, seen]) as ParsedTrial;
    const exit = await runTrial(parsed, { out: () => {}, err: (text) => { said += text; } }, { cwd, env: { ...env, RUNNER_TEMP: `${seen}-temp`, GITHUB_OUTPUT: outputs } });
    const output: Record<string, string> = Object.fromEntries((await readFile(outputs, 'utf8')).split('\n').filter(Boolean).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
    const row = output['trial'] === undefined ? undefined : JSON.parse(await readFile(output['trial'], 'utf8')) as Record<string, unknown>;
    return { exit, said, output, row, ran: await readFile(seen, 'utf8') };
  };
  return { cwd, run };
}

describe('variance trial run', () => {
  it.each(['main', ''])('runs the whole suite where the run asks for a selection with VARIANCE_AUTHORITY_SINCE=%j, and exits as the command does', async (since) => {
    const { run } = await project();
    const { exit, ran } = await run({ VARIANCE_AUTHORITY_SINCE: since }, 3);
    expect(exit).toBe(3);
    expect(ran).toBe('since unset');
  });

  it('says why a run whose tests left no record is not counted, and never that nothing failed', async () => {
    const { run } = await project();
    const { said, output, row } = await run({ VARIANCE_AUTHORITY_SINCE: '' }, 1);
    expect(said).toContain('this run is not counted, because the tests left no record of this run at its commit');
    expect(output).toMatchObject({ 'trial-artifact': 'variance-trial-unit', 'trial-line': said.trim() });
    expect(row).not.toHaveProperty('failed');
    expect(row).toHaveProperty('unread');
  });

  it.each([
    [{}, 'selection is off'],
    [{ VARIANCE_AUTHORITY_SINCE: '', GITHUB_RUN_ATTEMPT: '2' }, 'attempt 2'],
    [{ VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_GRAIN: 'case' }, 'VARIANCE_AUTHORITY_GRAIN=case'],
    [{ VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_AT_DISTANCE: '0-1' }, 'VARIANCE_AUTHORITY_AT_DISTANCE=0-1'],
    [{ VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_BUDGET: '15' }, 'VARIANCE_AUTHORITY_BUDGET=15'],
    [{ VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_RAN_AT: 'abc' }, 'VARIANCE_AUTHORITY_RAN_AT=abc'],
    [{ VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_GRAIN: 'line' }, 'is not a grain'],
  ])('runs the command and keeps no row with %j', async (env, why) => {
    const { run } = await project();
    const { exit, ran, said, output } = await run(env);
    expect(exit).toBe(0);
    expect(ran).toBe('since unset');
    expect(said).toContain(why);
    expect(output).not.toHaveProperty('trial');
  });

  it('counts a run whose host leaves the attempt empty', async () => {
    const { run } = await project();
    expect((await run({ VARIANCE_AUTHORITY_SINCE: '', GITHUB_RUN_ATTEMPT: '' })).said).not.toContain('attempt');
  });

  it('writes no file where no workflow would be told of it', async () => {
    const { cwd } = await project();
    const temp = join(cwd, 'temp');
    const parsed = parseArgs(['trial', 'run', '--suite', 'unit', '--', process.execPath, '-e', '']) as ParsedTrial;
    let said = '';
    await runTrial(parsed, { out: () => {}, err: (text) => { said += text; } }, { cwd, env: { VARIANCE_AUTHORITY_SINCE: '', RUNNER_TEMP: temp } });
    expect(said).toContain('Selection trial');
    expect(existsSync(temp)).toBe(false);
  });

  it('exits as the command does where the outputs of the step cannot be written', async () => {
    const { cwd } = await project();
    let said = '';
    const parsed = parseArgs(['trial', 'run', '--suite', 'unit', '--', process.execPath, '-e', 'process.exit(3)']) as ParsedTrial;
    const exit = await runTrial(parsed, { out: () => {}, err: (text) => { said += text; } }, { cwd, env: { VARIANCE_AUTHORITY_SINCE: '', RUNNER_TEMP: cwd, GITHUB_OUTPUT: cwd } });
    expect(exit).toBe(3);
    expect(said).toContain('EISDIR');
  });

  it('runs the command when the trial cannot name its suite, and says so', async () => {
    const { run } = await project();
    const { exit, ran, said } = await run({ VARIANCE_AUTHORITY_SINCE: '' }, 0, ['--suite', 'nowhere']);
    expect({ exit, ran }).toEqual({ exit: 0, ran: 'since unset' });
    expect(said).toMatch(/not counted, because .*nowhere/u);
  });

  it('runs the command where the project declares no suite and none is named, and asks for one', async () => {
    const { run } = await project('{}\n');
    const { exit, ran, said } = await run({ VARIANCE_AUTHORITY_SINCE: '' }, 0, []);
    expect({ exit, ran }).toEqual({ exit: 0, ran: 'since unset' });
    expect(said).toMatch(/not counted, because .*needs --suite/u);
  });

  it('computes the selection from the reading the run was handed, as the runner would', async () => {
    const { cwd, run } = await project();
    const handed = join(cwd, 'handed-reading.json');
    const { row } = await run({ VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_READING: handed });
    expect(row).toMatchObject({ refused: expect.stringContaining(handed) });
  });

  it('keeps the selection computed before the tests ran', async () => {
    const { cwd, run } = await project();
    await writeFile(join(cwd, 'changed.ts'), 'export const changed = 1;\n');
    git(cwd, ['add', '-A']);
    git(cwd, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'second']);
    const { row } = await run({ VARIANCE_AUTHORITY_SINCE: 'HEAD~1' });
    expect(row).not.toHaveProperty('refused');
    expect(row).toMatchObject({ suite: 'unit', selection: { skip: [] } });
  });

  it('is what the program runs for `trial`, and the program exits as the command does', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_SINCE', undefined);
    onTestFinished(() => { vi.unstubAllEnvs(); });
    let said = '';
    const exit = await main(['trial', 'run', '--', process.execPath, '-e', 'process.exit(3)'], { out: () => {}, err: (text) => { said += text; } });
    expect(exit).toBe(3);
    expect(said).toContain('selection is off');
  });

  it('refuses a command that does not exist', async () => {
    const { cwd } = await project();
    const parsed = parseArgs(['trial', 'run', '--', 'no-such-command-here']) as ParsedTrial;
    await expect(runTrial(parsed, { out: () => {}, err: () => {} }, { cwd, env: {} })).rejects.toThrow('no such command');
  });

  it('keeps why a record nothing can read stopped the selection and the count, on one line', async () => {
    const { cwd, run } = await project();
    const record = await ownRecord(cwd, 'unit');
    await mkdir(dirname(record), { recursive: true });
    await writeFile(record, 'not a record');
    await writeFile(commitRunsFile(record), 'not a list of runs');
    const { row, said } = await run({ VARIANCE_AUTHORITY_SINCE: '' }, 1);
    expect(row).toMatchObject({ refused: expect.stringMatching(/./u), unread: expect.stringContaining(commitRunsFile(record)) });
    expect(row).not.toHaveProperty('failed');
    expect(said.trim()).not.toContain('\n');
  });
});
