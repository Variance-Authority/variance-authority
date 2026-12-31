import {
  EDGE_KINDS,
  RUNTIME_EDGES,
  idOf,
  nodeAt,
  nodesOfKind,
  type NodeId,
  type Relations,
} from '@variance-authority/core/relate';
import { native } from '../addon.js';
import type { NativeModuleVerdict } from '../native-module-reads.js';
import { onlyListed } from '../repo-path.js';
import { declaredTsconfig } from '../typescript.js';

/**
 * The addon's verdict on `file`'s change, settled by what the graph says it
 * loads: a file declared to do something as it loads that the change starts or
 * stops loading makes it `load`, with those files in `effects`. The rule is the
 * addon's (`module_settled.rs`); this hands it the graph. `null` when either
 * text does not parse, `undefined` without the addon.
 *
 * Without `relations`, what a source loads in turn is not known, so starting or
 * stopping to load any is a load. No package is asked without a `root`, which leaves the assumption that
 * loading a module only declares what it exports.
 */
export function settledVerdict(
  root: string | undefined,
  relations: Relations | undefined,
  file: string,
  before: string,
  after: string,
): NativeModuleVerdict | null | undefined {
  const graph = relations && {
    lands: (from: string, sources: string[]) => [...(resolvedImports(root!, relations, from, sources) ?? [])],
    imports: (from: string) => importsOf(relations, from),
    loads: (files: string[]) => loadedFrom(relations, files),
  };
  return native()?.moduleVerdict?.(file, before, after, root, graph);
}

/**
 * Where each of `specifiers`, written in `file`, lands at the checkout, in
 * order: a root-relative file, an absolute path outside the checkout, or `''`
 * where it lands nowhere. `undefined` without the addon.
 */
export function resolvedImports(root: string, relations: Relations | undefined, file: string, specifiers: readonly string[]): readonly string[] | undefined {
  const scanner = native();
  if (scanner?.resolveSources === undefined) return undefined;
  return specifiers.length === 0 ? [] : scanner.resolveSources(root, file, [...specifiers], listedIn(relations), declaredTsconfig(root));
}

const LISTED = new WeakMap<Relations, string[]>();

/**
 * The files the graph holds under a tracked `build/`, which a landing there
 * needs the listing's word for ([`repo-path.ts`](../repo-path.ts)). A scan
 * records a file under `build/` only where Git lists it, so the graph carries
 * that word, and passing it lands an added import on the name the graph walks
 * from. Once per graph, because every changed file asks about the same one.
 */
export function listedIn(relations: Relations | undefined): string[] | undefined {
  if (relations === undefined) return undefined;
  let listed = LISTED.get(relations);
  if (listed === undefined) {
    listed = nodesOfKind(relations, 'file').map((id) => relations.names[id]!).filter(onlyListed);
    LISTED.set(relations, listed);
  }
  return listed;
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

/** These files and every file they load at runtime, at any depth, as the graph holds them. */
function loadedFrom(relations: Relations | undefined, files: readonly string[]): string[] {
  const loaded: string[] = [];
  const seen = new Set<NodeId>();
  for (const file of files) {
    const id = relations === undefined ? undefined : idOf(relations, 'file', file);
    if (relations === undefined || id === undefined) loaded.push(file);
    else seen.add(id);
  }
  for (const id of seen) {
    const node = nodeAt(relations!, id);
    if (node?.kind === 'file') loaded.push(node.name);
    for (const target of runtimeTargets(relations!, id)) seen.add(target);
  }
  return loaded;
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
