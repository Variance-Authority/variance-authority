import {
  EDGE_KINDS,
  RUNTIME_EDGES,
  idOf,
  nodeAt,
  type NodeId,
  type Relations,
} from '@variance-authority/core/relate';
import { native } from '../addon.js';
import type { NativeModuleVerdict } from '../native-module-reads.js';
import { declaredTsconfig } from '../typescript.js';

/**
 * The addon's verdict on `file`'s change, settled by what the graph says it
 * loads: a file declared to do something as it loads that the change starts or
 * stops loading makes it `load`, with those files in `effects`. The rule is the
 * addon's (`module_settled.rs`); this hands it the graph. `null` when either
 * text does not parse, `undefined` without the addon.
 *
 * Without `relations` that hold the file, or the `root` a source is resolved from, a
 * change that binds or drops an import is `load`. Without a `root` no package
 * is asked what it declares.
 */
export function settledVerdict(
  root: string | undefined,
  relations: Relations | undefined,
  file: string,
  before: string,
  after: string,
): NativeModuleVerdict | null | undefined {
  const graph = root === undefined || relations === undefined ? undefined : {
    holds: (from: string) => idOf(relations, 'file', from) !== undefined,
    lands: (from: string, sources: string[]) => [...(resolvedImports(root, relations, from, sources) ?? [])],
    imports: (files: string[]) => files.flatMap((from) => importsOf(relations, from)),
  };
  return native()?.moduleVerdict?.(file, before, after, root, graph);
}

/**
 * Where each of `specifiers`, written in `file`, lands at the checkout, in
 * order: a root-relative file, an absolute path outside the checkout, or `''`
 * where it lands nowhere. `undefined` without the addon. The graph's files are
 * the listing a landing under a tracked `build/` needs, because a scan records
 * a file there only where Git lists it.
 */
export function resolvedImports(root: string, relations: Relations | undefined, file: string, specifiers: readonly string[]): readonly string[] | undefined {
  const scanner = native();
  if (scanner === undefined) return undefined;
  return specifiers.length === 0 ? [] : scanner.resolveSources(root, file, [...specifiers], relations && ((path) => idOf(relations, 'file', path) !== undefined), declaredTsconfig(root));
}

/** What `file` imports at runtime, as the graph holds it. */
function importsOf(relations: Relations, file: string): string[] {
  const id = idOf(relations, 'file', file);
  if (id === undefined) return [];
  return runtimeTargets(relations, id).flatMap((target) => {
    const node = nodeAt(relations, target);
    return node?.kind === 'file' ? [node.name] : [];
  });
}

/** The files `id` loads at runtime, itself left out. */
export function runtimeTargets(relations: Relations, id: NodeId): readonly NodeId[] {
  const { offset, target, kind } = relations.depends;
  const targets: NodeId[] = [];
  for (let edge = offset[id]!; edge < offset[id + 1]!; edge += 1) {
    if (LOADS[kind[edge]!] === 1 && target[edge] !== id) targets.push(target[edge]!);
  }
  return targets;
}

const LOADS = new Uint8Array(EDGE_KINDS.length);
for (const kind of RUNTIME_EDGES) LOADS[EDGE_KINDS.indexOf(kind)] = 1;
