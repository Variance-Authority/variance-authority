// compass: variance-authority.reach
import type { SourceTree } from '@variance-authority/sense/source-index';

/** The tree the source index at `index` (the checkout's own by default) draws. */
export async function treeAt(root: string, index?: string): Promise<SourceTree> {
  const { sourceTreeOf } = await import('@variance-authority/sense/source-index');
  const tree = await sourceTreeOf(root, index);
  if (tree === null) throw new Error(`no source index is published at ${index ?? root}, so its imports cannot be walked`);
  return tree;
}
