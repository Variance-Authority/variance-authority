import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gitRead, gitReading } from './git-plain.js';

/**
 * A `git` first on `PATH` that answers `said` once, to the first command that
 * names `on`, and runs the real git for every other: a fetch from a slow remote
 * that fails, then succeeds. Each call is a line in `calls`.
 */
function flakyGit(dir: string, on: string, said: string): { readonly calls: () => number } {
  const real = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim() + '/git';
  const once = join(dir, 'once');
  const calls = join(dir, 'calls');
  writeFileSync(once, '');
  writeFileSync(join(dir, 'git'), [
    '#!/bin/sh',
    `case " $* " in *" ${on} "*) echo >> '${calls}'; if [ -f '${once}' ]; then rm '${once}'; echo '${said}' >&2; exit 128; fi;; esac`,
    `exec '${real}' "$@"`,
    '',
  ].join('\n'));
  chmodSync(join(dir, 'git'), 0o755);
  vi.stubEnv('PATH', `${dir}${delimiter}${process.env['PATH'] ?? ''}`);
  return { calls: () => (existsSync(calls) ? readFileSync(calls, 'utf8').length : 0) };
}

describe('a git read whose fetch from the remote fails once', () => {
  let root: string;
  let bin: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'va-git-plain-'));
    bin = mkdtempSync(join(tmpdir(), 'va-git-plain-bin-'));
    execFileSync('git', ['init', '--quiet'], { cwd: root });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '--allow-empty', '-m', 'one'], { cwd: root });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  });

  const PROMISOR = 'fatal: could not fetch 21de6549 from promisor remote';

  it('answers from a second try, waiting and in the background alike', async () => {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });
    const waiting = flakyGit(bin, 'rev-parse', PROMISOR);
    expect(gitRead(root, ['rev-parse', 'HEAD'])).toBe(head);
    expect(waiting.calls()).toBe(2);
    const background = flakyGit(mkdtempSync(join(bin, 'b-')), 'log', PROMISOR);
    expect(await gitReading(root, ['log', '-1', '--format=%H'])).toBe(head);
    expect(background.calls()).toBe(2);
  });

  it('answers any other failure from the first try', async () => {
    const flaky = flakyGit(bin, 'rev-parse', 'fatal: ambiguous argument');
    await expect(gitReading(root, ['rev-parse', 'HEAD'])).rejects.toThrow('ambiguous argument');
    expect(flaky.calls()).toBe(1);
  });
});
