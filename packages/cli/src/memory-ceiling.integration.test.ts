/// <depends path="./bin.ts" />
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';

/**
 * Every variance process watches its own memory: it warns past half its limit
 * and stops itself at the limit, 20 GiB unless `VARIANCE_AUTHORITY_MEMORY_LIMIT`
 * names another in MiB. Each case sets a limit below what any process holds, so
 * the guard's first look crosses it and no case allocates anything.
 */

const manifest = new URL('../package.json', import.meta.url);
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { variance: string } };
const executable = fileURLToPath(new URL(bin.variance, manifest));
const nodeEntry = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
const empty = mkdtempSync(join(tmpdir(), 'variance-memory-'));
afterAll(() => rmSync(empty, { recursive: true, force: true }));

function run(command: string, args: readonly string[], limit: string, path = process.env['PATH']) {
  const env = { ...process.env, VARIANCE_AUTHORITY_MEMORY_LIMIT: limit, PATH: path ?? '' };
  const { status, stderr, stdout } = spawnSync(command, args, { cwd: empty, env, encoding: 'utf8' });
  return { status, stderr, stdout };
}

const stopped = /^variance ask gaps: stopped itself holding [\d.]+ MiB of memory, past its limit of 1 MiB \(VARIANCE_AUTHORITY_MEMORY_LIMIT\)\. This is a defect in variance, not in your project\.$/mu;

it('stops the standalone binary that holds more than its limit, before it hands anything to Node', () => {
  // Node is off PATH: an unguarded binary hands `ask gaps` on, finds no Node, and exits 127.
  const { status, stderr } = run(executable, ['ask', 'gaps'], '1', empty);

  expect(stderr).toMatch(stopped);
  expect(status).toBe(2);
});

it('stops the Node entry that holds more than its limit, naming the command it ran', () => {
  const { status, stderr } = run(process.execPath, [nodeEntry, 'ask', 'gaps'], '1');

  expect(stderr).toMatch(stopped);
  expect(status).toBe(2);
});

it('answers as before, and says nothing of memory, under its limit', () => {
  const { status, stdout, stderr } = run(process.execPath, [nodeEntry, 'version'], '1048576');

  expect(stderr).not.toMatch(/memory/u);
  expect(stdout).toMatch(/^\d+\.\d+\.\d+/u);
  expect(status).toBe(0);
});

it('warns once past half its limit, naming the command, and answers as before', () => {
  // What this program holds at its first look, read from the stop a 1 MiB limit makes.
  const held = Number(/holding ([\d.]+) MiB/u.exec(run(process.execPath, [nodeEntry, 'version'], '1').stderr)?.[1]);
  expect(held).toBeGreaterThan(0);
  // The warning sits at 80% of that, and the stop at 160%, well above what `version` grows to.
  const limit = String(Math.ceil(held * 1.6));
  const { status, stdout, stderr } = run(process.execPath, [nodeEntry, 'version'], limit);

  const warnings = stderr.match(/^variance version: holds [\d.]+ MiB of memory, past half its limit of \d+ MiB; it stops itself at the limit \(VARIANCE_AUTHORITY_MEMORY_LIMIT\)\. This is a defect in variance, not in your project\.$/gmu);
  expect(warnings).toHaveLength(1);
  expect(stdout).toMatch(/^\d+\.\d+\.\d+/u);
  expect(status).toBe(0);
});

it('refuses a limit that is not a whole number of MiB, and runs nothing', () => {
  const { status, stdout, stderr } = run(process.execPath, [nodeEntry, 'version'], '20G');

  expect(stderr).toMatch(/^variance: VARIANCE_AUTHORITY_MEMORY_LIMIT is `20G`, not a whole number of MiB above 0\.$/mu);
  expect(stdout).toBe('');
  expect(status).toBe(2);
});
