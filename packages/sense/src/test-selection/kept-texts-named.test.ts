import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { native } from '../addon.js';
import { digestString } from '../digest.js';
import { recordPlaces, repositoryLayers } from './cache-layers.js';
import { copyNamedTexts } from './kept-texts-named.js';
import { seedTestCoverage } from './seed-record.js';
import { landRun } from './commit-runs.js';
import { readCommitRuns } from './commit-runs-read.js';
import type { TestCoverage } from './coverage.js';
import { narrowByExecution } from './file-readers.js';
import { withIndexLock } from './index-lock.js';
import { KEPT_TEXTS, keepText, keptDigests, keptTexts } from './kept-texts.js';

/** What happens right before a record is written, for a landing in the middle of a seeding. */
const meanwhile = vi.hoisted(() => ({ writing: async (_file: string): Promise<void> => {} }));
vi.mock('./record-bytes.js', async (original) => {
  const real = await original<typeof import('./record-bytes.js')>();
  return { ...real, writeCoverageBytes: async (file: string, bytes: Uint8Array) => { await meanwhile.writing(file); await real.writeCoverageBytes(file, bytes); } };
});

/**
 * A layer keeps the texts some record names and no other, so a day of edits
 * between two commits leaves the last text of each record, not every one. The
 * name of a dropped text stays listed: an undone edit is found by it.
 */

const FILE = 'src/two.ts';
const text = (value: string): string => `export const value = '${value}';\n`;
const [COMMITTED, FIRST, SECOND, OTHER] = ['committed', 'first', 'second', 'other'].map(text) as [string, string, string, string];

interface Checkout {
  readonly root: string;
  readonly cacheRoot: string;
  readonly commit: string;
  readonly git: (...args: string[]) => Promise<string>;
  readonly top: string;
  /** Run a suite over `text` on disk and land it, as a runner's teardown does. */
  readonly run: (text: string, record?: string) => Promise<string>;
  readonly kept: () => readonly string[];
  readonly read: (digest: string) => string | undefined;
}

async function checkout(run: (at: Checkout) => Promise<void>): Promise<void> {
  const scratch = await realpath(await mkdtemp(resolve(tmpdir(), 'variance-named-texts-')));
  const root = resolve(scratch, 'repository');
  const cacheRoot = resolve(scratch, 'cache');
  try {
    await mkdir(resolve(root, 'src'), { recursive: true });
    await writeFile(resolve(root, FILE), COMMITTED, 'utf8');
    const git = async (...args: string[]): Promise<string> => (await promisify(execFile)('git', args, { cwd: root })).stdout.trim();
    await git('init', '--quiet');
    await git('config', 'user.email', 'fixture@example.invalid');
    await git('config', 'user.name', 'Fixture');
    await git('add', '--all');
    await git('commit', '--quiet', '--message', 'one value');
    const commit = await git('rev-parse', 'HEAD');
    const { top } = repositoryLayers(root, cacheRoot);
    await run({
      root,
      cacheRoot,
      commit,
      git,
      top,
      run: async (over, record = 'coverage.bin') => {
        await writeFile(resolve(root, FILE), over, 'utf8');
        const coverageFile = resolve(top, record);
        await mkdir(dirname(coverageFile), { recursive: true });
        await landRun(coverageFile, recording(over, commit), root, cacheRoot);
        return coverageFile;
      },
      kept: keptDigests(root, cacheRoot),
      read: keptTexts(root, cacheRoot),
    });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function recording(over: string, commit: string): TestCoverage {
  const tests = ['test/two.test.ts'];
  return {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    commit,
    tests: tests.map((file) => ({ file, complete: true, preconditions: [] })),
    modules: [{
      file: FILE,
      sourceDigest: digestString(over),
      instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module', digest: `block:${digestString(over)}`, name: '', path: 'module', startLine: 1, endLine: 1, source: true, testFiles: tests }],
    }],
  };
}

const digests = (...texts: string[]): string[] => texts.map(digestString).sort();

const storedAt = (top: string, digest: string): string => resolve(top, KEPT_TEXTS, digest.replace(/^[^:]+:/u, ''));

describe('a landing leaves only the texts a record names', () => {
  it('empties the text of the run before once a run over a further edit replaced it, and still lists it', async () => {
    await checkout(async (at) => {
      await at.run(FIRST);
      await at.run(SECOND);

      expect((await stat(storedAt(at.top, digestString(FIRST)))).size).toBe(0);
      expect(at.kept()).toEqual(digests(FIRST, SECOND));
      expect(at.read(digestString(SECOND))).toBe(SECOND);
    });
  });

  it('keeps again a text it had dropped', async () => {
    await checkout(async (at) => {
      await at.run(FIRST);
      await at.run(SECOND);
      await at.run(FIRST);

      expect(at.read(digestString(FIRST))).toBe(FIRST);
    });
  });

  it('keeps a text the record of another suite names', async () => {
    await checkout(async (at) => {
      await at.run(OTHER, 'suites/other/coverage.bin');
      await at.run(FIRST, 'suites/unit/coverage.bin');
      await at.run(SECOND, 'suites/unit/coverage.bin');

      expect([OTHER, FIRST, SECOND].map((over) => at.read(digestString(over)))).toEqual([OTHER, undefined, SECOND]);
    });
  });

  it('keeps a text only the record a worktree was seeded with names', async () => {
    await checkout(async (at) => {
      await at.run(FIRST);
      const worktree = resolve(at.root, '..', 'worktree');
      await at.git('worktree', 'add', '--quiet', '--detach', worktree, at.commit);
      const own = resolve(repositoryLayers(worktree, at.cacheRoot).top, 'coverage.bin');
      await mkdir(dirname(own), { recursive: true });
      expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture-instrumentation', at.cacheRoot))).toBeDefined();
      await at.run(SECOND);

      expect(keptTexts(worktree, at.cacheRoot)(digestString(FIRST))).toBe(FIRST);
    });
  });

  it('gives a worktree the text its copied record names when the primary checkout lands a run during the copy', async () => {
    await checkout(async (at) => {
      // By default each checkout has a cache of its own, so the primary's landing does not see the worktree's record.
      vi.stubEnv('VARIANCE_AUTHORITY_CACHE', undefined);
      const worktree = resolve(at.root, '..', 'worktree');
      await at.git('worktree', 'add', '--quiet', '--detach', worktree, at.commit);
      const { base, top } = repositoryLayers(worktree);
      const land = async (over: string): Promise<void> => {
        await writeFile(resolve(at.root, FILE), over, 'utf8');
        await landRun(resolve(base, 'coverage.bin'), recording(over, at.commit), at.root);
      };
      await mkdir(base, { recursive: true });
      await mkdir(top, { recursive: true });
      await land(FIRST);
      const own = resolve(top, 'coverage.bin');
      let landed = 0;
      meanwhile.writing = async (file) => { if (file === own && landed++ === 0) await land(SECOND); };
      try {
        await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture-instrumentation'));

        expect(landed).toBe(1);
        expect(keptTexts(at.root)(digestString(FIRST))).toBeUndefined();
        expect(keptTexts(worktree)(digestString(FIRST))).toBe(FIRST);
      } finally {
        meanwhile.writing = async () => {};
        vi.unstubAllEnvs();
      }
    });
  });

  it.each(['coverage.bin', 'record'])('keeps a text that a record outside the cache, `%s`, names', async (file) => {
    await checkout(async (at) => {
      await at.run(FIRST, resolve(at.root, '..', 'outside', file));
      expect(at.read(digestString(FIRST))).toBe(FIRST);
      await at.run(SECOND);

      expect([FIRST, SECOND].map((over) => at.read(digestString(over)))).toEqual([FIRST, SECOND]);
    });
  });

  it('selects the tests of an undone edit over a record copied aside before its text was dropped', async () => {
    await checkout(async (at) => {
      const copied = resolve(at.root, '..', 'copied.bin');
      await copyFile(await at.run(FIRST), copied);
      await at.run(SECOND);
      expect(at.read(digestString(FIRST))).toBeUndefined();
      await writeFile(resolve(at.root, FILE), COMMITTED, 'utf8');

      const { entered } = await narrowByExecution(copied, '', { sourceAt: () => COMMITTED, keptText: at.read, keptDigests: at.kept });

      expect(entered).toEqual(['test/two.test.ts']);
    });
  });

  it.each(['coverage.bin', 'coverage.runs.json'])('drops nothing while another suite\'s %s cannot be read, and lands the run', async (name) => {
    await checkout(async (at) => {
      await at.run(OTHER, 'suites/other/coverage.bin');
      await writeFile(resolve(at.top, 'suites/other', name), 'not a record', 'utf8');
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await at.run(FIRST);
      const file = await at.run(SECOND);

      expect([FIRST, OTHER, SECOND].map((over) => at.read(digestString(over)))).toEqual([FIRST, OTHER, SECOND]);
      expect(warned.mock.lastCall?.[0]).toContain(resolve(at.top, 'suites/other', name));
      warned.mockRestore();
      expect((await readCommitRuns(file))?.landings?.at(-1)?.texts).toEqual({ [FILE]: digestString(SECOND) });
    });
  });
});

describe('a cache directory that cannot be read or written', () => {
  it('drops nothing while the records from outside the cache cannot be listed', async () => {
    await checkout(async (at) => {
      await at.run(FIRST);
      await writeFile(resolve(at.top, '.outside'), 'not a directory', 'utf8');
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await at.run(SECOND);

      expect(warned.mock.lastCall?.[0]).toContain('no text kept for an earlier run was dropped');
      warned.mockRestore();
      expect(at.read(digestString(FIRST))).toBe(FIRST);
    });
  });

  it('warns that a text a copied record names could not be kept', async () => {
    await checkout(async (at) => {
      const record = await at.run(FIRST);
      const other = resolve(at.root, '..', 'other');
      await mkdir(other);
      await writeFile(resolve(other, KEPT_TEXTS), 'not a directory', 'utf8');
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
      await copyNamedTexts(at.top, other, record);

      expect(warned.mock.lastCall?.[0]).toContain(other);
      warned.mockRestore();
    });
  });

  it('finds the layer\'s own record beside a `suites` that is not a directory', async () => {
    await checkout(async (at) => {
      await at.run(FIRST);
      await writeFile(resolve(at.top, 'suites'), 'not a directory', 'utf8');

      expect(await recordPlaces(at.top)).toEqual([at.top]);
    });
  });
});

describe('a kept text is compressed', () => {
  const LONG = COMMITTED.repeat(200);
  const digest = digestString(LONG);

  async function layer(run: (top: string, stored: string) => Promise<void>): Promise<void> {
    const top = await realpath(await mkdtemp(resolve(tmpdir(), 'variance-packed-text-')));
    try {
      await run(top, storedAt(top, digest));
    } finally {
      await rm(top, { recursive: true, force: true });
    }
  }

  it('takes a fraction of its source on disk', async () => {
    await layer(async (top, stored) => {
      expect(await keepText(top, digest, LONG)).toBe(true);

      expect((await stat(stored)).size).toBeLessThan(LONG.length / 10);
    });
  });

  it('reads one an older build stored as it was', async () => {
    await layer(async (top, stored) => {
      await mkdir(dirname(stored), { recursive: true });
      await writeFile(stored, LONG, 'utf8');

      expect(native()!.keptText!([top], digest)).toBe(LONG);
      expect(native()!.keptText!([top], digestString(FIRST))).toBeNull();
    });
  });

  it('replaces one an older build stored as it was', async () => {
    await layer(async (top, stored) => {
      await mkdir(dirname(stored), { recursive: true });
      await writeFile(stored, LONG, 'utf8');

      expect(await keepText(top, digest, LONG)).toBe(true);

      expect((await readFile(stored)).length).toBeLessThan(LONG.length / 10);
    });
  });
});
