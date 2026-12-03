import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readPublishedSources, sourceIndexChain, sourceIndexPath, updateSourceIndex } from '@variance-authority/sense';
import { indexOutput } from './index-command.js';
import { cloneOf, git } from './mainline-fixture.js';
import { SOURCES, ciPublished, ciPublishes, coldRecords } from './source-index-fixture.js';
import { fetchFromMainline } from './source-index-share.js';

/**
 * A checkout of a repository that opted in to carrying CI's index, layering
 * its own part over the mainline's: from nothing, and again once its merge
 * base moves to a commit the share holds an index for.
 */

const asked = vi.hoisted(() => ({ names: [] as string[], images: [] as string[], stopAfter: undefined as number | undefined }));
vi.mock('./mainline-entry.js', async (actual) => {
  const real = await actual<typeof import('./mainline-entry.js')>();
  return {
    ...real,
    // The share as it is, with every entry asked for and every image downloaded written down; one that stops answering images after `stopAfter`.
    mainlineEntry: async (...args: Parameters<typeof real.mainlineEntry>) => {
      asked.names.push(String(args[1]));
      const found = await real.mainlineEntry(...args);
      if ('miss' in found) return found;
      return {
        ...found,
        held: {
          ...found.held,
          image: (digest: string) => {
            if (asked.stopAfter !== undefined && asked.images.length >= asked.stopAfter) return Promise.reject(new Error('the connection dropped'));
            asked.images.push(digest);
            return found.held.image(digest);
          },
        },
      };
    },
  };
});

let home: string;
const cwd = process.cwd();
const files = Object.keys(SOURCES).length;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-source-index-layered-'));
  asked.names = [];
  asked.images = [];
  asked.stopAfter = undefined;
});

afterEach(async () => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

/** A fresh clone of `origin` with no index anywhere, `local` changed in it, indexed from its own cache. */
async function freshClone(origin: string, local: (clone: string) => Promise<void> = edited) {
  const clone = await cloneOf(home, origin);
  await local(clone);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'clone-cache'));
  process.chdir(clone);
  return clone;
}

/** One module edited in the working tree. */
async function edited(clone: string): Promise<void> {
  await writeFile(join(clone, 'src/c.ts'), "import { b } from './b';\nexport const c = b + 2;\n");
}

/**
 * CI moves `main` on by editing `a.ts` and `b.ts`, and publishes again; the
 * clone takes it, keeping its own edit. The commit CI published at, and the
 * segments of the index it published.
 */
async function mainlineMovesOn(ci: string, clone: string) {
  await writeFile(join(ci, 'src/a.ts'), "import { applyDiscount } from './total';\nexport const a = applyDiscount(20);\n");
  await writeFile(join(ci, 'src/b.ts'), "import { a } from './a';\nexport const b = a + 3;\n");
  await git(ci, 'commit', '--quiet', '-am', 'main moves on');
  const { first: moved } = await ciPublishes(home, ci);
  const published = await segmentsOf(sourceIndexPath(ci));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'clone-cache'));
  await git(clone, 'pull', '--quiet', '--ff-only');
  return { moved, published };
}

/** The segments of the index at `path`, by digest. */
async function segmentsOf(path: string): Promise<readonly string[]> {
  return (await sourceIndexChain(path))?.segments.map((segment) => segment.digest) ?? [];
}

describe('`variance index` on an opted-in checkout with no index', () => {
  it('starts from the index the mainline published, and reads again only the module the checkout changed', async () => {
    const { origin, first } = await ciPublished(home, true);
    const clone = await freshClone(origin);

    const out = await indexOutput({ cwd: clone });

    const path = sourceIndexPath(clone);
    expect(out.split('\n')[0]).toBe(`source index built from the one fetched, main's at ${first.slice(0, 12)}: ${String(files)} files, 1 read again, at ${path}`);
    expect((await readPublishedSources(path)).records).toEqual(await coldRecords(home, clone));
  });

  it.each<[string, (clone: string) => Promise<void>]>([
    ['a file edited', edited],
    ['a file added', (clone) => writeFile(join(clone, 'src/e.ts'), "import { d } from './d';\nexport const e = d;\n")],
    ['a file deleted', (clone) => git(clone, 'rm', '--quiet', 'src/d.ts').then(() => undefined)],
    ['a file moved', (clone) => git(clone, 'mv', 'src/d.ts', 'src/e.ts').then(() => undefined)],
    ['a manifest added', (clone) => writeFile(join(clone, 'package.json'), JSON.stringify({ name: 'laptop', type: 'module' }))],
    ['a tsconfig added', (clone) => writeFile(join(clone, 'tsconfig.json'), JSON.stringify({ compilerOptions: { baseUrl: 'src' } }))],
    ['an untracked file', (clone) => writeFile(join(clone, 'notes.ts'), "export const notes = 'mine';\n")],
  ])('holds what a cold index holds over the fetched one, with %s', async (_, local) => {
    const { origin } = await ciPublished(home, true);
    const clone = await freshClone(origin, local);

    const update = await updateSourceIndex(clone, { fetch: fetchFromMainline });

    expect(update.fetched).toMatch(/^main's at /);
    expect((await readPublishedSources(sourceIndexPath(clone))).records).toEqual(await coldRecords(home, clone));
  });

  it('fetches nothing for a checkout whose repository did not opt in, and reads every file', async () => {
    const { origin } = await ciPublished(home, false);
    const clone = await freshClone(origin);

    const update = await updateSourceIndex(clone, { fetch: fetchFromMainline });

    expect(asked.names.filter((name) => name.startsWith('source-index-'))).toEqual([]);
    expect(update).toMatchObject({ was: 'missing', files, reread: files });
    expect(update.fetched).toBeUndefined();
  });

  it('starts from the fetched index on the next run after a download stopped part way', async () => {
    const { origin } = await ciPublished(home, true);
    const clone = await freshClone(origin);
    asked.stopAfter = 0;
    const stopped = await updateSourceIndex(clone, { fetch: fetchFromMainline });
    expect(stopped.fetched).toBeUndefined();
    asked.stopAfter = undefined;

    const next = await updateSourceIndex(clone, { fetch: fetchFromMainline });

    expect(next.fetched).toMatch(/^main's at /);
    expect((await readPublishedSources(sourceIndexPath(clone))).records).toEqual(await coldRecords(home, clone));
  });
});

describe('`variance index` on an opted-in checkout whose merge base moved', () => {
  it('downloads only the segments it does not hold, and reads again only what the checkout changed since', async () => {
    const { ci, origin } = await ciPublished(home, true);
    const clone = await freshClone(origin);
    await updateSourceIndex(clone, { fetch: fetchFromMainline });
    const path = sourceIndexPath(clone);
    const held = new Set(await segmentsOf(path));
    const { moved, published } = await mainlineMovesOn(ci, clone);
    const lacking = published.filter((digest) => !held.has(digest));
    asked.images = [];

    const update = await updateSourceIndex(clone, { fetch: fetchFromMainline });

    expect(update).toMatchObject({ was: 'published', fetched: `main's at ${moved.slice(0, 12)}`, files, reread: 1 });
    expect(lacking.length).toBeGreaterThan(0);
    expect(lacking.length).toBeLessThan(published.length);
    expect(asked.images).toHaveLength(lacking.length);
    expect((await readPublishedSources(path)).records).toEqual(await coldRecords(home, clone));
  });

  it('asks the share nothing and writes nothing on a run where the merge base has not moved', async () => {
    const { origin } = await ciPublished(home, true);
    const clone = await freshClone(origin);
    await updateSourceIndex(clone, { fetch: fetchFromMainline });
    await updateSourceIndex(clone, { fetch: fetchFromMainline });
    const path = sourceIndexPath(clone);
    const before = await readFile(path);
    asked.names = [];

    const update = await updateSourceIndex(clone, { fetch: fetchFromMainline });

    expect(asked.names).toEqual([]);
    expect(update).toMatchObject({ was: 'published', reread: 0 });
    expect(await readFile(path)).toEqual(before);
  });
});
