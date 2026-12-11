/// <depends path="./bin.ts" />
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

/**
 * `variance-authority-help` watches its own memory as the `variance` command
 * does: the server it starts lives as long as its client. A limit below what any
 * process holds makes the guard's first look cross it, so nothing is allocated.
 */

const BIN = fileURLToPath(new URL('../dist/bin.js', import.meta.url));

it('stops itself past its limit before it answers, naming the command it ran', () => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [BIN, '--help'], {
    env: { ...process.env, VARIANCE_AUTHORITY_MEMORY_LIMIT: '1' },
    encoding: 'utf8',
  });

  expect(stderr).toMatch(/^variance-authority-help --help: stopped itself holding [\d.]+ MiB of memory, past its limit of 1 MiB \(VARIANCE_AUTHORITY_MEMORY_LIMIT\)\./mu);
  expect(stdout).toBe('');
  expect(status).toBe(2);
});
