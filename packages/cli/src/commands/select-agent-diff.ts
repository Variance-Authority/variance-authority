/** Select a complete patch against the index published by the host daemon. */
// compass: variance-authority.reach

import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { digestBytes } from '@variance-authority/core/format';
import { readPublishedSources } from '@variance-authority/sense/published';
import { daemonCaughtUp, outsideCheckout, readAgentDiff, sourceIndexPath } from '@variance-authority/sense/source-index';
import { headOf } from '../share-lines.js';
import { sourceGraphFor } from './source-graph.js';

export async function agentDiffFor(root: string, file: string, base: string | undefined, recorded: string | undefined) {
  if (base === undefined || recorded !== base) return undefined;
  try {
    const evidence = await readAgentDiff(root, file, base);
    if (evidence === undefined) return undefined;
    const index = sourceIndexPath(root);
    if (!outsideCheckout(await realpath(root), await realpath(dirname(index)))) return undefined;
    if (await daemonCaughtUp(index, () => {}) !== true) return undefined;
    const before = await stat(index, { bigint: true });
    const published = await readPublishedSources(index);
    if (published.state !== 'published') return undefined;
    const names = new Map(published.records.map(({ file: path, digest }) => [path, digest]));
    if (evidence.changes.gone.some((path) => names.has(path))) return undefined;
    const current = await Promise.all(evidence.changes.changed.map(async (path) => {
      const expected = names.get(path);
      if (expected === undefined) return false;
      const bytes = await readFile(join(root, path));
      if (!expected.startsWith('git:')) return digestBytes(bytes) === expected;
      const hash = createHash(base.length === 40 ? 'sha1' : 'sha256');
      hash.update(`blob ${bytes.length}\0`).update(bytes);
      return `git:${hash.digest('hex')}` === expected;
    }));
    if (!current.every(Boolean)) return undefined;
    const paths = [...evidence.changes.changed, ...evidence.changes.gone];
    const { relations } = await sourceGraphFor(root, ['.'], [], [], false, paths, published);
    // Glob matching opens the index separately, so a concurrent publication invalidates the combined answer.
    const after = await stat(index, { bigint: true });
    if (before.ino !== after.ino || before.size !== after.size || before.ctimeNs !== after.ctimeNs) return undefined;
    return await headOf(root) === base ? { patch: evidence.patch, paths, relations } : undefined;
  } catch {
    return undefined;
  }
}
