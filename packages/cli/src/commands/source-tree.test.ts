import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { treeAt } from './source-tree.js';

it('refuses a checkout with no source index by what cannot be done without one', async () => {
  const root = await mkdtemp(join(tmpdir(), 'variance-source-tree-'));
  try {
    await expect(treeAt(root)).rejects.toThrow('so its imports cannot be walked');
  } finally {
    await rm(root, { recursive: true });
  }
});
