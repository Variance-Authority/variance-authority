/// <depends path="../bin.ts" />
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const manifest = new URL('../../package.json', import.meta.url);
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { variance: string } };
const executable = fileURLToPath(new URL(bin.variance, manifest));
const nodeEntry = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));

/** `variance` at `root` twice: the native executable with Node absent from PATH, and the same command answered by TypeScript. */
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
    oracle: (args: readonly string[], input = '') => spawnSync(process.execPath, [nodeEntry, ...args], { cwd: join(root, from), env, encoding: 'utf8', input }),
  };
}
