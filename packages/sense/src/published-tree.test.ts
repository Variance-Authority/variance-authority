import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { updateSourceIndex } from './published.js';

/**
 * Only a read of the index tells damage apart: an error raised before the
 * index is read is the caller's to see, never a damaged index to restore or update.
 */
describe('the tree of a published index', () => {
  let root: string;
  let index: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'variance-published-tree-'));
    await writeFile(join(root, 'a.ts'), 'export const a = 1;\n');
    for (const args of [['init', '--quiet'], ['add', '.'], ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'fixture']]) {
      execFileSync('git', args, { cwd: root });
    }
    index = join(root, 'source-index.bin');
    await updateSourceIndex(root, { index });
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('is drawn whole from an index that stands', async () => {
    const { publishedTree } = await import('./published-tree.js');
    const drawn = await publishedTree(root, { ci: true, step: 'variance index', announce: () => {}, index });
    expect(drawn.state).toBe('published');
    expect(drawn.tree?.has('a.ts')).toBe(true);
  });

  it('refuses with the error that stopped the read, not as a damaged index, when the config names no tsconfig', async () => {
    await writeFile(join(root, 'variance.config.json'), JSON.stringify({ typescript: { tsconfig: 'missing.json' } }));
    vi.resetModules();
    const { publishedTree } = await import('./published-tree.js');

    await expect(publishedTree(root, { ci: true, step: 'variance index', announce: () => {}, index })).rejects.toThrow('names missing.json, which is not a file');
  });
});
