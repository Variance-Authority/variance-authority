// compass: variance-authority.reach
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { regionEffects } from './region-effects.js';

/**
 * A checkout holding a module, a README, and a path `dir.ts` that is a
 * directory: what `regionEffects` answers for each, read off the disk.
 */
let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'region-effects-'));
  await writeFile(join(root, 'tally.ts'), 'let total = 0;\nexport function add(n: number): void {\n  total += n;\n}\n');
  await writeFile(join(root, 'README.md'), '# tally\n');
  await mkdir(join(root, 'dir.ts'));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('regionEffects', () => {
  it('answers a module the checkout holds, says why one the disk refuses was not read, and leaves out a file that is not a module or is not there', () => {
    const answer = regionEffects(root, new Map([['tally.ts', undefined], ['README.md', undefined], ['dir.ts', undefined], ['gone.ts', undefined]]));

    expect([...answer.keys()]).toEqual(['tally.ts', 'dir.ts']);
    expect(answer.get('tally.ts')).toEqual([expect.objectContaining({ returns: false, writes: true })]);
    expect(answer.get('dir.ts')).toEqual({ unread: expect.stringContaining('Is a directory') });
  });
});
