/**
 * Which packages import each other in a cycle, and which cycles a change
 * closed, changed or opened.
 *
 * A code map gives every package of a cycle one layer, and outside a cycle
 * every import goes down to a lower layer. So two packages of one layer are
 * joined by an import only inside a cycle, and following those imports, in
 * either direction, gives each cycle whole. The layers are where the cycles
 * were found, and nothing here finds them again.
 *
 * It performs no I/O: it reads the lists a code map kept.
 */

// compass: variance-authority.reach.relations

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { NativeOrientPackageLayer } from './native-orient.js';

/** What a cycle is read from: a package, its layer and the packages it imports. */
export type CyclePackage = Pick<NativeOrientPackageLayer, 'package' | 'layer' | 'takes'>;

/** One package importing another. */
export interface PackageImport {
  readonly from: string;
  readonly to: string;
}

/** A cycle the head map holds and the base does not hold with the same packages. */
export interface CycleNow {
  /** In code-unit order. */
  readonly packages: readonly string[];
  /** Its packages that were in none of the base cycles it overlaps: all of them when the change closed it. */
  readonly joined: readonly string[];
  /** Packages of those base cycles that are not in it. */
  readonly left: readonly string[];
  /** Imports between its packages that the base does not have. */
  readonly added: readonly PackageImport[];
  /** Imports between the packages of it and of those base cycles that the head does not have. */
  readonly removed: readonly PackageImport[];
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
  const layers = new Map(packages.map((entry) => [entry.package, entry.layer]));
  const beside = new Map<string, string[]>();
  const join = (from: string, to: string): void => {
    const known = beside.get(from);
    if (known === undefined) beside.set(from, [to]);
    else known.push(to);
  };
  for (const { package: from, layer, takes } of packages) {
    for (const to of takes) {
      if (to === from || layers.get(to) !== layer) continue;
      join(from, to);
      join(to, from);
    }
  }
  const cycles: string[][] = [];
  const seen = new Set<string>();
  for (const start of beside.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const cycle = [start];
    for (const name of cycle) {
      for (const next of beside.get(name)!) {
        if (seen.has(next)) continue;
        seen.add(next);
        cycle.push(next);
      }
    }
    cycles.push(cycle.sort(codeUnitOrder));
  }
  return cycles.sort((a, b) => b.length - a.length || codeUnitOrder(a[0]!, b[0]!));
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

/** Compare the cycles of two maps; a cycle both hold with the same packages is not told. */
export function cycleMoves(base: readonly CyclePackage[], head: readonly CyclePackage[]): CycleMoves {
  const before = packageCycles(base);
  const after = packageCycles(head);
  const now: CycleNow[] = [];
  for (const packages of after) {
    const held = new Set(packages);
    const was = new Set(before.filter((cycle) => cycle.some((name) => held.has(name))).flat());
    const joined = packages.filter((name) => !was.has(name));
    const left = [...was].filter((name) => !held.has(name)).sort(codeUnitOrder);
    if (joined.length === 0 && left.length === 0 && before.some((cycle) => cycle.length === packages.length && held.has(cycle[0]!))) continue;
    now.push({
      packages,
      joined,
      left,
      added: importsOnlyIn(head, base, held),
      removed: importsOnlyIn(base, head, new Set([...held, ...was])),
    });
  }
  const cycling = new Set(after.flat());
  const gone = before
    .filter((cycle) => !cycle.some((name) => cycling.has(name)))
    .map((packages) => ({ packages, removed: importsOnlyIn(base, head, new Set(packages)) }));
  return { now, gone };
}
