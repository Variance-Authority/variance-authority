import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { parseStoresFor } from './parse-store.js';

vi.mock('./addon.js', () => ({ native: () => ({ parseStorePaths: (root: string) => [join(root, 'cache', 'parses.bin')] }) }));

it('keeps the parse store available when a source file has a Git filter', async () => {
  const root = await mkdtemp(join(tmpdir(), 'variance-filtered-cache-'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  try {
    git('init', '--quiet');
    git('config', 'filter.fixture.clean', 'cat');
    git('config', 'filter.fixture.smudge', 'cat');
    await writeFile(join(root, '.gitattributes'), 'filtered.ts filter=fixture\n');
    await writeFile(join(root, 'filtered.ts'), 'export const filtered = true;\n');
    await writeFile(join(root, 'ordinary.ts'), 'export const ordinary = true;\n');
    git('add', '.');

    expect(await parseStoresFor(root)).toEqual([join(root, 'cache', 'parses.bin')]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
