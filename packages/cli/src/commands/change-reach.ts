// compass: variance-authority.reach
/**
 * What a change may reach through the runtime imports of a source graph, and
 * which tests a load it could not read selected, asked before a recorded test
 * is left to another run. `select --local` asks what is
 * worth running now, and leaves a test that mocks the change
 * ([`select-local.ts`](./select-local.ts)). A branch asks this of its own change
 * ([`select-mainline.ts`](./select-mainline.ts)) and a merge queue of each side
 * of a merge ([`select-tested.ts`](./select-tested.ts)); each decides for
 * itself what a load the graph could not read costs.
 */

import { EDGE_KINDS, RUNTIME_EDGES, affectedBy, idOf, type Affected, type Relations } from '@variance-authority/core/relate';
import type { SelectionCause, SelectionReason } from '@variance-authority/sense/narrowing';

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

/** Whether the file `id` leads to `name`, and only by a `/// <depends>`. */
function onlyDeclares(relations: Relations, id: number, name: string): boolean {
  const { depends, names } = relations;
  let declared = false;
  for (let edge = depends.offset[id]!; edge < depends.offset[id + 1]!; edge++) {
    if (names[depends.target[edge]!] !== name) continue;
    if (EDGE_KINDS[depends.kind[edge]!] !== 'depends') return false;
    declared = true;
  }
  return declared;
}

/** The files `reason` selects a test by. */
function namedBy(reason: SelectionReason): readonly string[] {
  switch (reason.kind) {
    case 'precondition': return [reason.name];
    case 'region': return [reason.file];
    case 'importer': return reason.trail;
    case 'reader': return [reason.file, reason.reader];
  }
}

/**
 * Whether what moved may have pointed a load the graph could not read at
 * another file. A module whose only link to what moved is a `/// <depends>` is
 * as the record saw it, so the record holds what it loads.
 */
function mayLoadElsewhere(relations: Relations, reason: SelectionReason): boolean {
  const files = namedBy(reason);
  return files.some((file, at) => loadsUnread(relations, file)
    && (reason.kind !== 'importer' || at === 0 || !onlyDeclares(relations, idOf(relations, 'file', file)!, files[at - 1]!)));
}

/** The tests of `because` selected by way of a load the graph could not read, which what moved may have pointed elsewhere. */
export function selectedBlind(relations: Relations, because: readonly SelectionCause[]): ReadonlySet<string> {
  return new Set(because.filter(({ via }) => via.some((reason) => mayLoadElsewhere(relations, reason))).map(({ test }) => test));
}
