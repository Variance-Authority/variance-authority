// compass: variance-authority.reach.crossings
/** What each package's own tests entered, as the page carries it, and the imports that lead from a package to one its own tests cover less. */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { DrawnMap, MapPackage } from './code-map.js';

/** `part` of `whole` in percent, to one decimal. */
export function percentOf(part: number, whole: number): number {
  return Math.round((part / whole) * 1000) / 10;
}

/** The regions of one package, the source no test loaded among them, and those entered. */
export interface OwnCount {
  readonly regions: number;
  /** Entered by a test of any package. */
  readonly any: number;
  /** Entered by a test of the package itself. */
  readonly own: number;
}

/** The count of every package a recorded suite loaded source of, by directory; a package in neither list was loaded by none. */
export interface OwnCounts {
  readonly packages: Readonly<Record<string, OwnCount>>;
  /** Why a package a suite did load source of has no count, by directory. */
  readonly uncounted: Readonly<Record<string, string>>;
  /** Each suite with a record the counts leave out, and why. */
  readonly left: readonly string[];
}

/** The counts a page carries, or why it carries none. */
export type ViewOwn = OwnCounts | { readonly unread: string };

/** One import, from a package to one whose own tests entered a smaller share of it. */
export interface Gap {
  readonly from: MapPackage;
  readonly to: MapPackage;
  /** The share of each that its own tests entered, in percent as the page writes it, and how many points apart they are. */
  readonly high: number;
  readonly low: number;
  readonly gap: number;
}

/** The imports of `map` that go from a package to one its own tests cover less, the widest gap first; two shares that read the same are no gap, and a package with no count is at neither end. */
export function gapsOf(map: DrawnMap, { packages }: OwnCounts): readonly Gap[] {
  const named = new Map(map.packages.map((held) => [held.package, held]));
  return map.packages
    .flatMap((from) => {
      const upper = packages[from.directory];
      if (upper === undefined) return [];
      return from.takes.flatMap((taken): Gap[] => {
        const to = named.get(taken);
        const lower = to === undefined ? undefined : packages[to.directory];
        if (to === undefined || lower === undefined) return [];
        const [high, low] = [percentOf(upper.own, upper.regions), percentOf(lower.own, lower.regions)];
        return high > low ? [{ from, to, high, low, gap: Math.round((high - low) * 10) / 10 }] : [];
      });
    })
    .sort((a, b) => b.gap - a.gap || codeUnitOrder(a.from.package, b.from.package) || codeUnitOrder(a.to.package, b.to.package));
}
