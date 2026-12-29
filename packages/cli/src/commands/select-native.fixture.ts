/// <depends path="../bin.ts" />
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { recutSelection, selectRecorded } from '@variance-authority/sense/suites';
import { expect } from 'vitest';

const manifest = new URL('../../package.json', import.meta.url);
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { variance: string } };
const executable = fileURLToPath(new URL(bin.variance, manifest));
const nodeEntry = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));

/** `variance` at `root` twice: the native executable with Node absent from PATH, and the same command entered through Node. Both ask the one selector, so equal answers say only that neither entry changes them. */
export function commands(root: string, ci = 'false', from = '.') {
  const env = { ...process.env, CI: ci, npm_config_user_agent: '' };
  const gitPath = join(root, '.git', 'git-path');
  mkdirSync(gitPath);
  const windows = process.platform === 'win32';
  const git = execFileSync(windows ? 'where.exe' : 'which', ['git'], { encoding: 'utf8' }).split(/\r?\n/u)[0]!;
  if (windows) copyFileSync(git, join(gitPath, 'git.exe'));
  else symlinkSync(git, join(gitPath, 'git'));
  return {
    native: (args: readonly string[], input = '') => spawnSync(executable, args, { cwd: join(root, from), env: { ...env, PATH: gitPath }, encoding: 'utf8', input }),
    byNode: (args: readonly string[], input = '') => spawnSync(process.execPath, [nodeEntry, ...args], { cwd: join(root, from), env, encoding: 'utf8', input }),
  };
}

/** Every leg cut from the one answer a plan stores is the leg the record itself answers. */
export function legs(root: string, args: readonly string[]): void {
  const after = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  if (after('--diff') !== undefined || after('--execution') !== undefined) return;
  const asked = { root, suite: 'unit', since: after('--since'), noGit: args.includes('--no-git') };
  const stored = selectRecorded({ ...asked, atDistance: '0-' })?.answer;
  expect(stored).toBeDefined();
  for (const partition of [false, true]) {
    for (const atDistance of ['0', '0-1', '1', '1-', '2-', '0-']) {
      const cut = recutSelection(stored!, { atDistance, partition });
      const direct = selectRecorded({ ...asked, atDistance, partition });
      expect(comparable(cut), `${atDistance} ${partition}`).toEqual(comparable(direct?.answer));
    }
  }
}

/** A leg names its reasons by place, and one cut from a stored answer keeps the places of the whole. */
function comparable(answer: string | undefined): unknown {
  const { reasons = [], selected, held, ...said } = JSON.parse(answer!) as {
    reasons?: unknown[]; selected?: { test: string; reasons: number[] }[]; held?: { legNotes?: number };
  };
  return { ...said, held: { ...held, legNotes: 0 }, selected: selected?.map(({ test, reasons: at }) => ({ test, why: at.map((one) => reasons[one]) })) };
}
