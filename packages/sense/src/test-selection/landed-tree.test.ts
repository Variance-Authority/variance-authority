import { mkdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { digestString } from '../digest.js';
import { landedTree, ranOverTexts, type LandedTree } from './landed-tree.js';
import { checkout, FILE, NOTED } from './landing.fixture.js';

describe('what a landing asks git', () => {
  // Git answers from its untracked cache only in the shape the scan asks (`tree.ts`);
  // asked in any other, every landing pays a walk of the whole checkout.
  it('asks git what moved in the shape its untracked cache answers, so a landing does not walk every file', async () => {
    await checkout(async (at) => {
      const files = 200;
      for (let file = 0; file < files; file += 1) await writeFile(resolve(at.root, 'src', `f${file}.ts`), `${file}\n`, 'utf8');
      await at.git('add', '--all');
      await at.git('commit', '--quiet', '--message', 'a directory of files');
      await at.git('config', 'core.untrackedCache', 'true');
      await writeFile(resolve(at.root, FILE), NOTED, 'utf8');
      // Older than the index, so git does not distrust the cache it is about to write.
      const past = new Date(Date.now() - 60_000);
      for (const directory of [at.root, resolve(at.root, 'src')]) await utimes(directory, past, past);
      await at.git('status', '--porcelain');
      const trace = resolve(at.cacheRoot, 'git-trace');
      await mkdir(at.cacheRoot, { recursive: true });

      vi.stubEnv('GIT_TRACE2_PERF', trace);
      let landed: LandedTree | undefined;
      try {
        landed = await landedTree(at.root);
      } finally {
        vi.unstubAllEnvs();
      }

      expect(landed?.changes).toEqual({ changed: [FILE], gone: [] });
      const visited = [...(await readFile(trace, 'utf8')).matchAll(/paths-visited:(\d+)/gu)].map(([, count]) => Number(count));
      expect(visited.length).toBeGreaterThan(0);
      expect(Math.max(...visited)).toBeLessThan(files);
    });
  });
});

describe('the texts a run ran over, as its landing names them', () => {
  const DATA = 'src/rate.json';
  const GONE = 'src/gone.json';
  const NEW = 'src/new.json';
  const NONE = { modules: [], tests: [] };

  it('names each file no row measures as not known, and nothing for a clean tree', async () => {
    await checkout(async (at) => {
      await writeFile(resolve(at.root, DATA), '1\n', 'utf8');
      await writeFile(resolve(at.root, GONE), '1\n', 'utf8');
      await at.git('add', '--all');
      await at.git('commit', '--quiet', '--message', 'data');
      expect(await ranOverTexts(await landedTree(at.root), NONE)).toEqual({});

      await writeFile(resolve(at.root, DATA), '2\n', 'utf8');
      await writeFile(resolve(at.root, NEW), '3\n', 'utf8');
      await rm(resolve(at.root, GONE));
      const before = new Date(Date.now() - 3_600_000);
      for (const file of [DATA, NEW]) await utimes(resolve(at.root, file), before, before);

      expect(await ranOverTexts(await landedTree(at.root), NONE)).toEqual({ [DATA]: null, [GONE]: null, [NEW]: null });
    });
  });

  it('names a file its tests held two texts of as not known, whichever came first', async () => {
    // One of the two would stand for both, and with that one back on disk the test that held the other is skipped.
    await checkout(async (at) => {
      await writeFile(resolve(at.root, DATA), '1\n', 'utf8');
      await at.git('add', '--all');
      await at.git('commit', '--quiet', '--message', 'data');
      await writeFile(resolve(at.root, DATA), '2\n', 'utf8');
      const landed = await landedTree(at.root);
      const held = (text: string) => ({ preconditions: [{ name: DATA, digest: digestString(text) }] });
      const ran = (...tests: ReturnType<typeof held>[]) => ranOverTexts(landed, { modules: [], tests });

      expect(await ran(held('2\n'), held('2\n'))).toEqual({ [DATA]: digestString('2\n') });
      expect(await ran(held('1\n'), held('2\n'))).toEqual({ [DATA]: null });
      expect(await ran(held('2\n'), held('1\n'), held('2\n'))).toEqual({ [DATA]: null });
    });
  });
});
