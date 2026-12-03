import { execFileSync } from 'node:child_process';
import { appendFile, readdir, rm, utimes } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parseStorePath, pruneParseStore } from './parse-store.js';
import { updateSourceIndex } from './published.js';
import { sourceIndexPath } from './source-index.js';
import { git, parseStoreCases, signedBlobs, write } from './test-support/parse-store-fixture.js';

/**
 * What the parse store a cache keeps reclaims: a parse, and the signature of
 * the blob it read, that no standing root names once the grace has passed.
 */
describe('the parse store, pruned', () => {
  const { cache, checkout, storedKeys } = parseStoreCases();

  it('reclaims the parses only a removed root named, and keeps every one a standing root or a young write names', async () => {
    const root = await checkout();
    await updateSourceIndex(join(root, 'packages/a'));
    const named = new Set(await storedKeys());
    await updateSourceIndex(join(root, 'packages/b'));
    const all = await storedKeys();
    expect(all.length).toBeGreaterThan(named.size);

    await rm(dirname(sourceIndexPath(join(root, 'packages/b'))), { recursive: true, force: true });
    // Within the grace period nothing goes: a writer may not have published the root that names it yet.
    expect((await pruneParseStore(cache(), { graceMs: 60 * 60 * 1000 })).dropped).toBe(0);
    expect(await storedKeys()).toEqual(all);

    const swept = await pruneParseStore(cache(), { graceMs: 0 });
    expect(swept.dropped).toBe(all.length - named.size);
    expect(new Set(await storedKeys())).toEqual(named);
  });

  it('reclaims the signature of a blob only a removed root parsed, and keeps the one a standing root parsed', async () => {
    const root = await checkout();
    const blob = (file: string) => execFileSync('git', ['rev-parse', `HEAD:${file}`], { cwd: root }).toString().trim();
    await updateSourceIndex(join(root, 'packages/a'));
    await updateSourceIndex(join(root, 'packages/b'));
    const [kept, gone] = [blob('packages/a/src/lens.ts'), blob('packages/b/src/only.ts')];
    expect(await signedBlobs(cache())).toEqual(expect.arrayContaining([kept, gone]));

    await rm(dirname(sourceIndexPath(join(root, 'packages/b'))), { recursive: true, force: true });
    await pruneParseStore(cache(), { graceMs: 0 });

    const signed = await signedBlobs(cache());
    expect(signed).toContain(kept);
    expect(signed).not.toContain(gone);
  });

  it('keeps the parses of a root whose chain cannot be read, which says nothing of what it names', async () => {
    const root = await checkout();
    await updateSourceIndex(join(root, 'packages/a'));
    await updateSourceIndex(join(root, 'packages/b'));
    const all = await storedKeys();
    // The header names a length the manifest no longer has.
    await appendFile(sourceIndexPath(join(root, 'packages/b')), 'x');

    expect((await pruneParseStore(cache(), { graceMs: 0 })).dropped).toBe(0);
    expect(await storedKeys()).toEqual(all);
  });

  it('leaves the store as it is without the addon, which is all that reads or writes it', async () => {
    const root = await checkout();
    await updateSourceIndex(join(root, 'packages/a'));
    const all = await storedKeys();
    vi.resetModules();
    vi.doMock('./addon.js', () => ({ native: () => undefined }));
    try {
      const without = await import('./parse-store.js');
      expect(await without.pruneParseStore(cache(), { graceMs: 0 })).toEqual({ dropped: 0 });
    } finally {
      vi.doUnmock('./addon.js');
      vi.resetModules();
    }
    expect(await storedKeys()).toEqual(all);
  });

  it('keeps every parse through a compaction, and reclaims one no root names once it is old', async () => {
    const root = await checkout();
    await updateSourceIndex(join(root, 'packages/b'));
    await rm(dirname(sourceIndexPath(join(root, 'packages/b'))), { recursive: true, force: true });
    // Enough roots, each adding a parse of its own, to bring the store past the segments it keeps apart.
    for (let at = 0; at < 16; at += 1) {
      await write(root, `packages/many${String(at)}/index.ts`, `export const many = ${String(at)};\n`);
    }
    git(root, 'add', '.');
    git(root, 'commit', '--quiet', '-m', 'many');
    const segments = `${parseStorePath(cache())}.segments`;
    for (let at = 0; at < 15; at += 1) await updateSourceIndex(join(root, `packages/many${String(at)}`));
    const old = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    for (const name of await readdir(segments)) await utimes(join(segments, name), old, old);
    const before = await storedKeys();
    // This append compacts the store into one segment, which holds every parse the segments did.
    await updateSourceIndex(join(root, 'packages/many15'));
    expect((await readdir(segments)).length).toBe(1);
    expect((await storedKeys()).length).toBe(before.length + 1);

    const swept = await pruneParseStore(cache(), { graceMs: 60 * 60 * 1000 });
    expect(swept.dropped).toBeGreaterThan(0);
  });
});
