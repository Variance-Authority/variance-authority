// compass: variance-authority.reach
/**
 * What a change may reach through the runtime imports of a source graph, asked
 * before a recorded test is left to another run. `select --local` asks what is
 * worth running now, and leaves a test that mocks the change
 * ([`select-local.ts`](./select-local.ts)). A branch asks this of its own change
 * ([`select-mainline.ts`](./select-mainline.ts)) and a merge queue of each side
 * of a merge ([`select-tested.ts`](./select-tested.ts)); each decides for
 * itself what a load the graph could not read costs.
 */

import { EDGE_KINDS, RUNTIME_EDGES, affectedBy, idOf, type Affected, type Relations } from '@variance-authority/core/relate';

/**
 * The files whose imports lead to `changed`. A mock cuts no import here: a
 * runner loads the module to learn the shape of a mock given none.
 */
export function reachOfChange(relations: Relations, changed: Parameters<typeof affectedBy>[1]): Affected {
  return affectedBy(relations, changed, { through: RUNTIME_EDGES, shadows: new Map() });
}

/** Whether `file` holds a load the graph could not read, which may lead anywhere. */
export function loadsUnread(relations: Relations, file: string): boolean {
  const id = idOf(relations, 'file', file);
  return id !== undefined && relations.unknown[id] === 1;
}

/** Whether `file` leads to `name`, and only by a `/// <depends>`. */
export function onlyDeclares(relations: Relations, file: string, name: string): boolean {
  const { depends, names } = relations;
  const id = idOf(relations, 'file', file);
  if (id === undefined) return false;
  let declared = false;
  for (let edge = depends.offset[id]!; edge < depends.offset[id + 1]!; edge++) {
    if (names[depends.target[edge]!] !== name) continue;
    if (EDGE_KINDS[depends.kind[edge]!] !== 'depends') return false;
    declared = true;
  }
  return declared;
}
