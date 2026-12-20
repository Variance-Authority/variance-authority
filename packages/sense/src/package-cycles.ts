/**
 * Which packages import each other in a cycle, and which cycles a change
 * closed or opened.
 *
 * `core/relate` finds the cycles; this gives it the imports between packages
 * and compares what it found in two maps.
 *
 * It performs no I/O: it reads the lists a code map kept.
 */

// compass: variance-authority.reach.relations

import { cyclesOf, relationsOf } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { NativeOrientPackageLayer } from './native-orient.js';

/** What a cycle is read from: a package and the packages it imports. */
export type CyclePackage = Pick<NativeOrientPackageLayer, 'package' | 'takes'>;

/** One package importing another. */
export interface PackageImport {
  readonly from: string;
  readonly to: string;
}

/** A cycle the head map holds that brought together packages no one cycle of the base held. */
export interface CycleNow {
  /** In code-unit order. */
  readonly packages: readonly string[];
  /** Imports between its packages that the base does not have. */
  readonly added: readonly PackageImport[];
}

/** A cycle of the base none of whose packages is in a cycle of the head. */
export interface CycleGone {
  readonly packages: readonly string[];
  /** Imports between its packages that the head does not have. */
  readonly removed: readonly PackageImport[];
}

/** The cycles that differ between two code maps, the largest first. */
export interface CycleMoves {
  readonly now: readonly CycleNow[];
  readonly gone: readonly CycleGone[];
}

/** Each cycle's packages in code-unit order, the largest cycle first, then by name. */
export function packageCycles(packages: readonly CyclePackage[]): string[][] {
  const named = (name: string) => ({ kind: 'package' as const, name });
  const imports = relationsOf({
    relations: packages.flatMap(({ package: from, takes }) => takes.map((to) => ({ from: named(from), to: named(to), kind: 'depends-on' as const }))),
  });
  return cyclesOf(imports)
    .map((cycle) => cycle.map((id) => imports.names[id]!).sort(codeUnitOrder))
    .sort((a, b) => b.length - a.length || codeUnitOrder(a[0]!, b[0]!));
}

/** The imports between `among` that `held` has and `other` does not, in code-unit order. */
function importsOnlyIn(held: readonly CyclePackage[], other: readonly CyclePackage[], among: ReadonlySet<string>): PackageImport[] {
  const had = new Map(other.map((entry) => [entry.package, entry.takes]));
  return held
    .filter((entry) => among.has(entry.package))
    .flatMap(({ package: from, takes }) => takes
      .filter((to) => to !== from && among.has(to) && !had.get(from)?.includes(to))
      .map((to) => ({ from, to })))
    .sort((a, b) => codeUnitOrder(a.from, b.from) || codeUnitOrder(a.to, b.to));
}

/**
 * Compare the cycles of two maps. A cycle that only lost packages is not told:
 * nothing new is in it, and the layer moves name the package that left.
 */
export function cycleMoves(base: readonly CyclePackage[], head: readonly CyclePackage[]): CycleMoves {
  const before = packageCycles(base).map((packages) => new Set(packages));
  const after = packageCycles(head);
  const now = after
    .filter((packages) => !before.some((cycle) => packages.every((name) => cycle.has(name))))
    .map((packages) => ({ packages, added: importsOnlyIn(head, base, new Set(packages)) }));
  const cycling = new Set(after.flat());
  const gone = before
    .filter((cycle) => ![...cycle].some((name) => cycling.has(name)))
    .map((cycle) => ({ packages: [...cycle], removed: importsOnlyIn(base, head, cycle) }));
  return { now, gone };
}
