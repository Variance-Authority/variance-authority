import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { borrowed, stampOf } from '../packages/sense/native/borrow.mjs';

const ARTIFACT = 'scan.node';
const made: string[] = [];
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

/** A repository with a second worktree, and where each keeps its binary. */
function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-native-borrow-')));
  made.push(root);
  const main = join(root, 'main');
  const branch = join(root, 'a branch');
  mkdirSync(main);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: main, stdio: 'pipe' });
  git('init', '-q');
  git('-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-q', '--allow-empty', '-m', 'base');
  git('worktree', 'add', '-q', branch, '-b', 'branch');
  const place = (tree: string) => join(tree, 'npm/host');
  const built = (tree: string, bytes: string, identity?: string) => {
    mkdirSync(place(tree), { recursive: true });
    writeFileSync(join(place(tree), ARTIFACT), bytes);
    if (identity !== undefined) writeFileSync(join(place(tree), `${ARTIFACT}.tree`), `${stampOf(join(place(tree), ARTIFACT), identity)}\n`);
  };
  return { main, branch, place, built };
}

describe('a worktree takes the native binary another one built', () => {
  it('lays down the binary and its stamp when the inputs are the same', () => {
    const { main, branch, place, built } = fixture();
    built(main, 'compiled', 'same');
    built(branch, 'older', 'older inputs');
    expect(borrowed(branch, place(branch), ARTIFACT, 'same')).toBe(main);
    expect(readFileSync(join(place(branch), ARTIFACT), 'utf8')).toBe('compiled');
    expect(readFileSync(join(place(branch), `${ARTIFACT}.tree`), 'utf8')).toBe(`${stampOf(join(place(main), ARTIFACT), 'same')}\n`);
    expect(readdirSync(place(branch)).sort()).toEqual([ARTIFACT, `${ARTIFACT}.tree`]);
  });

  it('leaves a binary of other inputs, and one nothing vouches for', () => {
    for (const identity of ['other', undefined]) {
      const { main, branch, place, built } = fixture();
      built(main, 'compiled', identity);
      built(branch, 'mine', 'older inputs');
      expect(borrowed(branch, place(branch), ARTIFACT, 'same')).toBeUndefined();
      expect(readFileSync(join(place(branch), ARTIFACT), 'utf8')).toBe('mine');
    }
  });

  it('passes a worktree whose directory is gone', () => {
    const { main, branch, place, built } = fixture();
    rmSync(branch, { recursive: true });
    built(main, 'compiled', 'other');
    expect(borrowed(main, place(main), ARTIFACT, 'same')).toBeUndefined();
    expect(existsSync(branch)).toBe(false);
  });
});
