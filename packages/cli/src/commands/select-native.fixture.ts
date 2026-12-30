/// <depends path="../bin.ts" />
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const manifest = new URL('../../package.json', import.meta.url);
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { variance: string } };
const executable = fileURLToPath(new URL(bin.variance, manifest));
const nodeEntry = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));
const oracleEntry = process.env.VARIANCE_SELECTOR_ORACLE ?? nodeEntry;

/** Run without Node on PATH, or against a separate build when checking migration parity. */
export function commands(root: string, ci = 'false') {
  const env = { ...process.env, CI: ci, npm_config_user_agent: '' };
  const gitPath = join(root, '.git', 'git-path');
  mkdirSync(gitPath);
  const windows = process.platform === 'win32';
  const git = execFileSync(windows ? 'where.exe' : 'which', ['git'], { encoding: 'utf8' }).split(/\r?\n/u)[0]!;
  if (windows) copyFileSync(git, join(gitPath, 'git.exe'));
  else symlinkSync(git, join(gitPath, 'git'));
  return {
    native: (args: readonly string[], input?: string) => spawnSync(executable, args, { cwd: root, env: { ...env, PATH: gitPath }, encoding: 'utf8', input }),
    withNode: (args: readonly string[]) => spawnSync(executable, args, { cwd: root, env, encoding: 'utf8' }),
    nodeCli: (args: readonly string[]) => spawnSync(process.execPath, [nodeEntry, ...args], { cwd: root, env, encoding: 'utf8' }),
    oracle: (args: readonly string[], input?: string) => spawnSync(process.execPath, [oracleEntry, ...args], { cwd: root, env, encoding: 'utf8', input }),
  };
}
