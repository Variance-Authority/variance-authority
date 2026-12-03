import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { parseStoresFor } from './parse-store.js';
import { realPath } from './resolve.js';
import { CACHE_VARIABLE } from './test-selection/cache-layers.js';

it('keeps the parse store available when a source file has a Git filter', async () => {
  const root = realPath(await mkdtemp(join(tmpdir(), 'variance-filtered-cache-')));
  vi.stubEnv(CACHE_VARIABLE, join(root, 'cache'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  try {
    git('init', '--quiet');
    git('config', 'filter.fixture.clean', 'cat');
    git('config', 'filter.fixture.smudge', 'cat');
    await writeFile(join(root, '.gitattributes'), 'filtered.ts filter=fixture\n');
    await writeFile(join(root, 'filtered.ts'), 'export const filtered = true;\n');
    await writeFile(join(root, 'ordinary.ts'), 'export const ordinary = true;\n');
    git('add', '.');

    expect(await parseStoresFor(root)).toEqual([join(root, 'cache', 'test-selection', '.parses', 'parses.bin')]);
  } finally {
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  }
});
