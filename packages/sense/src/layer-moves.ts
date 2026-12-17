/**
 * Which packages changed dependency layer between two code maps, told as the
 * few moves that caused it and the count each one carried along.
 *
 * A package that moves layer moves the layer of everything above it. Listing
 * all of them would print one edit five hundred times, so a mover is one of two
 * things: a **cause**, whose own dependencies changed and whose layer moved
 * with them, or **carried**, whose dependencies are exactly what they were and
 * which moved only because something below it did. Each carried package is
 * counted once, under the package found by following the dependency that moved
 * it down to one whose own dependencies changed, so the counts add up to the
 * total.
 *
 * A package whose own dependencies changed and whose layer did not is **held**.
 * It still carries packages when its change opened or closed a cycle: the
 * packages of a cycle share a layer, so the others move and it may not.
 * Between causes, held packages and the packages that appeared or vanished,
 * every dependency a package started or stopped taking is told once, whether
 * or not a layer moved.
 *
 * It performs no I/O: it compares two lists a code map kept.
 */

// compass: variance-authority.reach.relations

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { NativeOrientPackageLayer as PackageLayer } from './native-orient.js';
import { packageCycles } from './package-cycles.js';

/** One package whose own dependencies changed and whose layer moved with them. */
export interface LayerCause {
  readonly package: string;
  readonly from: number;
  readonly to: number;
  /** Packages it started importing, in code-unit order. */
  readonly added: readonly string[];
  /** Packages it stopped importing, in code-unit order. */
  readonly removed: readonly string[];
  /** Packages that moved only because of this one, in code-unit order. */
  readonly carried: readonly string[];
}

/** One package whose own dependencies changed and whose layer did not. */
export interface LayerHeld {
  readonly package: string;
  readonly layer: number;
  /** Packages it started importing, in code-unit order. */
  readonly added: readonly string[];
  /** Packages it stopped importing, in code-unit order. */
  readonly removed: readonly string[];
  /** Packages that moved only because of this one, in code-unit order. */
  readonly carried: readonly string[];
}

/** A package in only one of the two maps, with its layer and every package it takes there. */
export interface LayerPresence {
  readonly package: string;
  readonly layer: number;
  /** In code-unit order: every edge it brought, or took away. */
  readonly takes: readonly string[];
}

/** The layer moves between two code maps: the causes with what each carried, and the packages that only appeared or vanished. */
export interface LayerMoves {
  /** Largest cascade first, then the largest move, then name. */
  readonly causes: readonly LayerCause[];
  /** Movers whose dependencies did not change: the sum of every `carried`, of the causes and the held. */
  readonly carried: number;
  /** Packages in both maps whose dependencies changed and whose layer held, in code-unit order. */
  readonly held: readonly LayerHeld[];
  /** In the head map and not the base: they have no earlier layer to move from. */
  readonly appeared: readonly LayerPresence[];
  /** In the base map and not the head. */
  readonly vanished: readonly LayerPresence[];
}

function without(names: readonly string[], others: readonly string[]): string[] {
  const held = new Set(others);
  return names.filter((name) => !held.has(name));
}

/** Compare two maps' package layers; each list is one map's `packages`. */
export function layerMoves(base: readonly PackageLayer[], head: readonly PackageLayer[]): LayerMoves {
  const before = new Map(base.map((entry) => [entry.package, entry]));
  const after = new Map(head.map((entry) => [entry.package, entry]));
  const presence = (entry: PackageLayer): LayerPresence => ({
    package: entry.package,
    layer: entry.layer,
    takes: [...entry.takes].sort(codeUnitOrder),
  });
  const appeared = head.filter((entry) => !before.has(entry.package)).map(presence).sort((a, b) => codeUnitOrder(a.package, b.package));
  const vanished = base.filter((entry) => !after.has(entry.package)).map(presence).sort((a, b) => codeUnitOrder(a.package, b.package));

  const moved = new Map<string, { from: PackageLayer; to: PackageLayer }>();
  const held: Omit<LayerHeld, 'carried'>[] = [];
  for (const to of head) {
    const from = before.get(to.package);
    if (from === undefined) continue;
    if (from.layer !== to.layer) moved.set(to.package, { from, to });
    else {
      const added = without(to.takes, from.takes);
      const removed = without(from.takes, to.takes);
      if (added.length > 0 || removed.length > 0) held.push({ package: to.package, layer: to.layer, added, removed });
    }
  }

  const changed = (name: string): boolean => {
    const { from, to } = moved.get(name)!;
    return without(to.takes, from.takes).length > 0 || without(from.takes, to.takes).length > 0;
  };

  // The movers a mover takes whose move is the one that moved it: for a rise,
  // the ones now sitting just below it; for a fall, the ones that sat just below it.
  const movers = (name: string): readonly string[] => {
    const { from, to } = moved.get(name)!;
    const rose = to.layer > from.layer;
    const moving = to.takes.filter((dependency) => moved.has(dependency));
    const near = moving.filter((dependency) => {
      const seen = moved.get(dependency)!;
      return (rose ? seen.to.layer : seen.from.layer) === (rose ? to.layer : from.layer) - 1;
    });
    return (near.length > 0 ? near : moving).sort(codeUnitOrder);
  };

  const users = new Map<string, string[]>();
  const unchanged = [...moved.keys()].filter((name) => !changed(name));
  for (const name of unchanged) {
    for (const dependency of movers(name)) users.set(dependency, [...(users.get(dependency) ?? []), name]);
  }

  // Whom each mover is counted under, the nearest first: one ring of movers at
  // a time, from the packages in `owner` up to whoever they moved.
  const owner = new Map<string, string>();
  const carry = (start: readonly string[]): void => {
    for (let ring = start; ring.length > 0;) {
      const next = [...new Set(ring.flatMap((name) => users.get(name) ?? []))].filter((name) => !owner.has(name));
      const below = new Set(ring);
      const found = next.map((name) => [name, owner.get(movers(name).find((dependency) => below.has(dependency))!)!] as const);
      for (const [name, cause] of found) owner.set(name, cause);
      ring = next;
    }
  };
  const sources = [...moved.keys()].filter(changed);
  for (const name of sources) owner.set(name, name);
  carry(sources);

  // No dependency moved what is left, so the cycle it is in opened or closed.
  // It is counted under the package whose import did that.
  if (unchanged.some((name) => !owner.has(name))) {
    const turned: string[] = [];
    for (const cycle of [...packageCycles(base), ...packageCycles(head)]) {
      const among = new Set(cycle);
      const turning = cycle.find((name) => {
        const [was, is] = [before.get(name)?.takes ?? [], after.get(name)?.takes ?? []];
        return before.has(name) && after.has(name) && [...without(was, is), ...without(is, was)].some((other) => among.has(other));
      });
      if (turning === undefined) continue;
      for (const name of cycle) {
        if (!moved.has(name) || owner.has(name)) continue;
        owner.set(name, turning);
        turned.push(name);
      }
    }
    carry(turned);
  }

  const carriedBy = new Map<string, string[]>();
  for (const name of moved.keys()) {
    const cause = owner.get(name);
    if (cause !== undefined && cause !== name) carriedBy.set(cause, [...(carriedBy.get(cause) ?? []), name]);
  }
  const carriedUnder = (name: string): string[] => (carriedBy.get(name) ?? []).sort(codeUnitOrder);

  const causes: LayerCause[] = [];
  for (const [name, { from, to }] of moved) {
    if (!changed(name)) continue;
    causes.push({
      package: name,
      from: from.layer,
      to: to.layer,
      added: without(to.takes, from.takes),
      removed: without(from.takes, to.takes),
      carried: carriedUnder(name),
    });
  }
  causes.sort(
    (a, b) =>
      b.carried.length - a.carried.length ||
      Math.abs(b.to - b.from) - Math.abs(a.to - a.from) ||
      codeUnitOrder(a.package, b.package),
  );
  const holding = held
    .map((entry) => ({ ...entry, carried: carriedUnder(entry.package) }))
    .sort((a, b) => codeUnitOrder(a.package, b.package));
  const carried = [...causes, ...holding].reduce((sum, entry) => sum + entry.carried.length, 0);
  return { causes, carried, held: holding, appeared, vanished };
}
