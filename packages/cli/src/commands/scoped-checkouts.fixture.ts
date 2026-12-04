// compass: variance-authority.reach
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll } from 'vitest';

/** A fresh directory, and a writer of files under it. */
export interface ScopedCheckout {
  readonly at: string;
  readonly write: (file: string, text: string) => Promise<void>;
}

/**
 * Directories named `<prefix>-…` under a cache of their own, which the file's
 * tests share: the cache is set before them, and it and every directory made
 * are removed after them.
 */
export function scopedCheckouts(prefix: string): () => Promise<ScopedCheckout> {
  let cache: string;
  let previous: string | undefined;
  const made: string[] = [];

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), `${prefix}-cache-`));
    previous = process.env['VARIANCE_AUTHORITY_CACHE'];
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  });

  afterAll(async () => {
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await Promise.all([cache, ...made].map((dir) => rm(dir, { recursive: true, force: true })));
  });

  return async () => {
    const at = await mkdtemp(join(tmpdir(), `${prefix}-`));
    made.push(at);
    const write = async (file: string, text: string): Promise<void> => {
      await mkdir(dirname(join(at, file)), { recursive: true });
      await writeFile(join(at, file), text);
    };
    return { at, write };
  };
}
