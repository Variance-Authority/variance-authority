import { mkdir, mkdtemp, rm, symlink, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';
import type { FileRecord } from '@variance-authority/core/relate';
import { readPublishedSources, updateSourceIndex } from '../published.js';
import { git, write } from './parse-store-fixture.js';

/**
 * A committed Git checkout with a warm source index, and a cold index of the
 * same tree to hold it against. Reuse is keyed by the digests Git holds, so
 * each edit is committed, as a pull or a branch switch brings it.
 */

const made: string[] = [];

afterEach(async () => {
  for (const path of made.splice(0)) await rm(path, { recursive: true, force: true });
});

export interface Checkout {
  readonly root: string;
  write(file: string, text: string): Promise<void>;
  remove(file: string): Promise<void>;
  commit(): void;
  /** Updates the warm index and says how many files it read again. */
  update(): Promise<number>;
  /** The warm index's records, and a cold index's of the same tree. */
  answers(): Promise<{ readonly warm: readonly FileRecord[]; readonly cold: readonly FileRecord[] }>;
}

/** `files` committed, with each `packages/<name>` of `links` installed as `node_modules/<name>`. */
export async function indexedCheckout(files: Readonly<Record<string, string>>, links: readonly string[]): Promise<Checkout> {
  const root = await mkdtemp(join(tmpdir(), 'variance-reuse-'));
  const cache = await mkdtemp(join(tmpdir(), 'variance-reuse-index-'));
  made.push(root, cache);
  const warm = join(cache, 'warm.index');
  let colds = 0;
  for (const [file, text] of Object.entries(files)) await write(root, file, text);
  await mkdir(join(root, 'node_modules'), { recursive: true });
  for (const name of links) await symlink(join(root, 'packages', name), join(root, 'node_modules', name));
  git(root, 'init', '--quiet');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'fixture');
  await updateSourceIndex(root, { index: warm });

  return {
    root,
    write: (file, text) => write(root, file, text),
    remove: (file) => unlink(join(root, file)),
    commit() {
      git(root, 'add', '-A');
      git(root, 'commit', '--quiet', '-m', 'edit');
    },
    update: async () => (await updateSourceIndex(root, { index: warm })).reread,
    async answers() {
      const cold = join(cache, `cold-${colds++}.index`);
      await updateSourceIndex(root, { index: cold });
      return {
        warm: (await readPublishedSources(warm)).records,
        cold: (await readPublishedSources(cold)).records,
      };
    },
  };
}
