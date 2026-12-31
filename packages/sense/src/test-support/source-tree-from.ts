import { EDGE_KINDS } from '@variance-authority/core/relate';
import { NONE, encodeSegment, intern, stringColumns } from '@variance-authority/core/segment';
import { openSourceTree, type SourceTree } from '../source-tree.js';

export type Edge = readonly [from: string, to: string, kind: (typeof EDGE_KINDS)[number]];

/** The tree `edges` draw, opened from the bytes the addon reads, so a case can state its imports and nothing else. */
export function sourceTreeFrom(edges: readonly Edge[]): SourceTree {
  const files = [...new Set(edges.flatMap(([from, to]) => [from, to]))].sort((left, right) => (left < right ? -1 : 1));
  const rows = files.map((file) => edges
    .filter(([from]) => from === file)
    .map(([, to, kind]) => [files.indexOf(to), EDGE_KINDS.indexOf(kind)] as const)
    .sort((left, right) => left[0] - right[0] || left[1] - right[1]));
  const offset = [0];
  for (const row of rows) offset.push(offset.at(-1)! + row.length);
  const { strings, id } = intern(files);
  const { blob, off } = stringColumns(strings);
  return openSourceTree(encodeSegment('variance-authority-source-tree', 2, {
    'strings.blob': blob,
    'strings.off': off,
    'files.path': Uint32Array.from(files, id),
    'files.unknown': new Uint32Array(files.length).fill(NONE),
    'edges.offset': Uint32Array.from(offset),
    'edges.target': Uint32Array.from(rows.flat(), ([to]) => to),
    'edges.kind': Uint8Array.from(rows.flat(), ([, kind]) => kind),
  }));
}
