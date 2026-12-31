import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';

/** A checkout to run `variance reach` in, and what the command said there. */

const cwd = process.cwd();
afterEach(() => process.chdir(cwd));

export function git(at: string, args: readonly string[]): void {
  execFileSync('git', args, { cwd: at, stdio: 'pipe' });
}

export function commit(at: string, files: Readonly<Record<string, string>>, message: string): void {
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(at, path, '..'), { recursive: true });
    writeFileSync(join(at, path), body);
  }
  git(at, ['add', '-A']);
  git(at, ['commit', '--quiet', '-m', message]);
}

/** A checkout with no `variance.config.json` in it, which is the whole point. */
export function checkout(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'va-reach-'));
  mkdirSync(root, { recursive: true });
  git(root, ['init', '--quiet', '--initial-branch', 'main']);
  git(root, ['config', 'user.email', 'fixture@example.test']);
  git(root, ['config', 'user.name', 'Fixture']);
  commit(root, files, 'the checkout');
  process.chdir(root);
  return root;
}

export interface Said {
  readonly code: number;
  readonly out: string;
  readonly err: string;
}

/** The pipeline's two steps: publish the index, then ask it. */
export async function reach(argv: readonly string[]): Promise<Said> {
  const index = argv.includes('--no-git') ? ['index', '--no-git'] : ['index'];
  await main(index, { out: () => {}, err: () => {} });
  let out = '';
  let err = '';
  const code = await main(argv, {
    out: (text) => {
      out += text;
    },
    err: (text) => {
      err += text;
    },
  });
  return { code, out, err };
}
