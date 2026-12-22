// compass: variance-authority/runtime/attention
/**
 * What the install changed, followed into this repository's code.
 *
 * A changed package is not a changed line: no diff of the source shows it, and
 * the name in the lockfile is often one nobody here imports. So each changed
 * package is walked against the arrows of the same graph the selection walks —
 * through the lockfile's `package → package` edges to the packages the source
 * imports, and from there to the files that import them — and the reviewer is
 * shown each step: the package that changed, the one of ours that depends on
 * it, the files that import that one, and the test files that run them.
 *
 * Nothing is walked here that the graph does not already say. The chain is the
 * walk's own trail, the shortest one; the test files are the case index's answer to the files
 * the bump changed (`beyondReach`), each changed whole, asked through
 * `narrowByJourneys`, which is how a selection over a journey file hears a bump.
 */

import { affectedBy, beyondReach, EDGE_KINDS, RUNTIME_EDGES, nodeAt, trailOf, type NodeId, type Relations } from '@variance-authority/core/relate';
import { declaredBehindFiles } from '@variance-authority/sense/drift';
import { dependsReaders, narrowByJourneys } from '@variance-authority/sense/selection';
import type { ExecutionIndex } from '@variance-authority/sense/execution';
import { readExecutionFor } from './execution-input.js';
import type { Review } from './review.js';

/** Changed packages that files here depend on, listed before the rest are counted. */
const PACKAGES = 20;
/** Importers named on one chain before the rest are counted. */
const IMPORTERS = 5;

/** One changed package, and the code in this repository that depends on it. */
export interface PackageReach {
  readonly name: string;
  /**
   * Each package a file here imports that depends on the changed one, the
   * changed one included when a file imports it directly, shortest chain
   * first. Empty when nothing here imports it or a package that depends on it.
   */
  readonly imported: readonly ImportedPackage[];
  /** How many files here depend on it, through any number of imports, the test files that run them left out. */
  readonly files: number;
  // TODO: name the version each side installed, `4.0.2 → 4.0.3`; the lockfile
  // readers keep an identity per package, not a version.
  /** Test files that import one of those files, or whose cases ran one, in code-unit order. */
  readonly tests: readonly string[];
}

export interface ImportedPackage {
  /** From the changed package to the one a file here imports: `['picomatch', 'micromatch']`. */
  readonly chain: readonly string[];
  /** The files that import the last package of the chain, in code-unit order. */
  readonly importers: readonly string[];
}

/**
 * {@link packagesReached} over the record at `from`, projected once onto every
 * module the packages' narrowings read: each file a bumped package changed, and
 * each module that declares (`/// <depends>`) it runs a file whose run loads one.
 * `held` answers when the bumps change no file.
 */
export async function packagesReachedIn(
  from: string,
  relations: Relations,
  names: readonly string[],
  held: ExecutionIndex,
): Promise<readonly PackageReach[]> {
  const { files } = beyondReach(relations, { packages: names, moved: [] });
  const read = [...files, ...dependsReaders(relations, declaredBehindFiles(relations, files))];
  const index = read.length === 0 ? held : (await readExecutionFor(from, new Map(read.map((file) => [file, []] as const)))).index;
  return packagesReached(names, relations, index);
}

/**
 * Each changed package, followed to the files that import it and the test
 * files that run them.
 *
 * A file is named under the package on the walk it imports with the shortest
 * chain back to the changed one, so a file that imports two packages on the
 * way is named once. A file that imports none of them depends on the change
 * through another file here, and is counted but not named.
 */
export function packagesReached(
  names: readonly string[],
  relations: Relations,
  index: ExecutionIndex,
): readonly PackageReach[] {
  return names.map((name) => {
    const { files, traversal } = affectedBy(relations, [{ kind: 'package', name }], { through: RUNTIME_EDGES });
    const chains = new Map<NodeId, readonly string[]>();
    const chainOf = (id: NodeId): readonly string[] => {
      let chain = chains.get(id);
      if (chain === undefined) chains.set(id, (chain = trailOf(traversal, id).map((step) => relations.names[step]!)));
      return chain;
    };
    const importers = new Map<NodeId, string[]>();
    for (const id of traversal.nodes) {
      const node = nodeAt(relations, id);
      if (node?.kind !== 'file') continue;
      const through = importedPackage(relations, traversal.mask, id, chainOf);
      if (through === undefined) continue;
      const held = importers.get(through);
      if (held === undefined) importers.set(through, [node.name]);
      else held.push(node.name);
    }
    const imported = [...importers]
      .map(([id, by]) => ({ chain: chainOf(id), importers: by.sort(order) }))
      .sort((left, right) => left.chain.length - right.chain.length || order(left.chain.join('\0'), right.chain.join('\0')));
    const changed = new Map(beyondReach(relations, { packages: [name], moved: [] }).files.map((file) => [file, []] as const));
    const tests = changed.size === 0 ? [] : narrowByJourneys(index, changed, { relations }).entered;
    const running = new Set(tests);
    return { name, imported, files: files.filter((file) => !running.has(file)).length, tests };
  });
}

/**
 * The package on the walk this file imports whose chain from the changed one
 * is shortest, read off the file's own edges rather than off the walk's: the
 * walk enters a file once, and may enter it from another file first.
 */
function importedPackage(
  relations: Relations,
  walked: Uint8Array,
  file: NodeId,
  chainOf: (id: NodeId) => readonly string[],
): NodeId | undefined {
  const { offset, target, kind } = relations.depends;
  let best: NodeId | undefined;
  for (let at = offset[file]!; at < offset[file + 1]!; at += 1) {
    const to = target[at]!;
    if (walked[to] !== 1 || EDGE_KINDS[kind[at]!] === 'type' || nodeAt(relations, to)?.kind !== 'package') continue;
    if (best === undefined || shorter(chainOf(to), chainOf(best))) best = to;
  }
  return best;
}

function shorter(left: readonly string[], right: readonly string[]): boolean {
  return left.length < right.length || (left.length === right.length && order(left.join('\0'), right.join('\0')) < 0);
}

/**
 * What the install changed, for a terminal or a comment: the packages files
 * here depend on, each with its chains, and the ones nothing here uses counted
 * on one line. A comparison that could not be made says why instead.
 */
export function installLines(review: Review, code: (value: string) => string, markdown: boolean): readonly string[] {
  const beyond = review.beyond;
  if (beyond === undefined) return [];
  if ('whole' in beyond) return ['', `📦 Installed packages could not be compared (${beyond.whole}).`];
  const lines: string[] = [];
  if (beyond.packages.length > 0) lines.push(...packageLines(beyond.packages, review.packages, code, markdown));
  if (beyond.moved.length > 0) {
    lines.push('', `Manifests whose entry points changed: ${beyond.moved.map(code).join(', ')}.`);
  }
  return lines;
}

function packageLines(
  changed: readonly string[],
  reached: readonly PackageReach[] | undefined,
  code: (value: string) => string,
  markdown: boolean,
): readonly string[] {
  const count = `${changed.length} installed package${changed.length === 1 ? '' : 's'} changed.`;
  const lead = `📦 ${markdown ? `**${count}**` : count}`;
  // A review read without the graph names the packages and nothing past them.
  if (reached === undefined) return ['', `${lead} ${listed(changed, code)}.`];
  const used = reached
    .filter((reach) => reach.imported.length > 0)
    .sort((left, right) => right.tests.length - left.tests.length || right.files - left.files || order(left.name, right.name));
  const unused = reached.filter((reach) => reach.imported.length === 0).map((reach) => reach.name);
  const lines = ['', used.length === 0
    ? lead
    : `${lead} Files here depend on ${used.length === changed.length ? (used.length === 1 ? 'it' : 'all of them') : `${used.length} of them`}. Each chain starts at the changed package and ends at the files that import it:`];
  if (used.length > 0) lines.push('');
  const [bullet, nested] = markdown ? ['- ', '  - '] : ['  ', '    '];
  for (const reach of used.slice(0, PACKAGES)) {
    lines.push(`${bullet}${code(reach.name)}: ${dependents(reach)}.`);
    for (const { chain, importers } of reach.imported) {
      const more = importers.length > IMPORTERS ? ` and ${importers.length - IMPORTERS} more` : '';
      const end = `${importers.slice(0, IMPORTERS).map(code).join(', ')}${more}`;
      lines.push(`${nested}${[...chain.map(code), end].join(' → ')}`);
    }
  }
  if (used.length > PACKAGES) lines.push(`${bullet}${used.length - PACKAGES} more, not listed here; \`--format json\` lists every one.`);
  if (unused.length > 0) {
    lines.push('', `No file here imports ${listed(unused, code)}, or a package that depends on ${unused.length === 1 ? 'it' : 'one of them'}.`);
  }
  return lines;
}

/** How many files depend on a package, and how many test files run them. */
function dependents(reach: PackageReach): string {
  const tests = reach.tests.length;
  const testFiles = `${tests} test file${tests === 1 ? '' : 's'}`;
  // Only test files import it: there is nothing else for them to run.
  if (reach.files === 0) return `${testFiles} depend${tests === 1 ? 's' : ''} on it, and nothing else here does`;
  const them = reach.files === 1 ? 'it' : 'them';
  const files = `${reach.files} file${reach.files === 1 ? ' depends' : 's depend'} on it`;
  return tests === 0 ? `${files}, and no test file runs ${them}` : `${files}, and ${testFiles} run${tests === 1 ? 's' : ''} ${them}`;
}

/** Names, with the ones past the listing limit counted. */
function listed(names: readonly string[], code: (value: string) => string): string {
  const shown = names.slice(0, PACKAGES).map(code).join(', ');
  return names.length > PACKAGES ? `${shown} and ${names.length - PACKAGES} more` : shown;
}

function order(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
