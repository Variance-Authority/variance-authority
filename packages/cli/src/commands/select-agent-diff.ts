/** Select a complete patch against the index published by the host daemon. */
// compass: variance-authority.reach

import { readFile, realpath, stat } from 'node:fs/promises';
import { dirname, extname, join } from 'node:path';
import { digestBytes } from '@variance-authority/core/format';
import { checkoutPath } from '@variance-authority/sense/checkout-path';
import { READABLE } from '@variance-authority/sense/names';
import { readPublishedSources } from '@variance-authority/sense/published';
import { daemonCaughtUp, decidesResolution, namesOnDisk, readAgentDiff, sourceIndexPath } from '@variance-authority/sense/source-index';
import { headOf } from '../share-lines.js';
import { sourceGraphFor } from './source-graph.js';

export async function agentDiffFor(root: string, file: string, base: string | undefined, recorded: string | undefined) {
  if (base === undefined || recorded !== base) return undefined;
  try {
    const evidence = await readAgentDiff(root, file, base);
    if (evidence === undefined) return undefined;
    const index = sourceIndexPath(root);
    if (!('outside' in checkoutPath(await realpath(root), await realpath(dirname(index))))) return undefined;
    if (await daemonCaughtUp(index, () => {}) !== true) return undefined;
    const before = await stat(index, { bigint: true });
    const published = await readPublishedSources(index);
    if (published.state !== 'published') return undefined;
    const names = new Map(published.records.map(({ file: path, digest }) => [path, digest]));
    if (evidence.changes.gone.some((path) => names.has(path) || decidesResolution(path))) return undefined;
    const gitPaths = evidence.changes.changed.filter((path) => names.get(path)?.startsWith('git:'));
    const blobs = await namesOnDisk(root, gitPaths, 'raw');
    const gitVerified = gitPaths.every((path) => names.get(path) === blobs.get(path));
    if (!gitVerified) return undefined;
    const current = await Promise.all(evidence.changes.changed.filter((path) => !names.get(path)?.startsWith('git:')).map(async (path) => {
      const expected = names.get(path);
      // A file outside the parser's inputs still moves as a whole in the selection.
      if (expected === undefined) return !READABLE.has(extname(path)) && !decidesResolution(path);
      return digestBytes(await readFile(join(root, path))) === expected;
    }));
    if (!current.every(Boolean)) return undefined;
    const paths = [...evidence.changes.changed, ...evidence.changes.gone];
    const { relations } = await sourceGraphFor(root, ['.'], [], [], false, paths, published);
    // Glob matching and the suite's before closure open the index separately.
    const stillPublished = async (): Promise<boolean> => {
      const after = await stat(index, { bigint: true }).catch(() => undefined);
      return after !== undefined && before.ino === after.ino && before.size === after.size && before.ctimeNs === after.ctimeNs;
    };
    const whilePublished = async <T>(read: Promise<T>): Promise<T | undefined> => {
      try {
        const answer = await read;
        return await stillPublished() ? answer : undefined;
      } catch (error) {
        if (await stillPublished()) throw error;
        return undefined;
      }
    };
    return await stillPublished() && await headOf(root) === base
      ? { patch: evidence.patch, paths, relations, whilePublished } : undefined;
  } catch {
    return undefined;
  }
}
