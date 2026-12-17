// compass: variance-authority.reach.crossings
/** What each package's own tests entered, as the page carries it, and the imports that lead from a package to one its own tests cover less. */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { DrawnMap, MapPackage } from './view-map.js';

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
  /** The share of each that its own tests entered, and how far apart they are. */
  readonly high: number;
  readonly low: number;
  readonly gap: number;
}

/** The share of `count` its package's own tests entered. */
export const ownShare = (count: OwnCount): number => count.own / count.regions;
/** A share in percent, to one decimal. */
export const percent = (share: number): number => Math.round(share * 1000) / 10;

/** The imports of `map` that go from a package to one its own tests cover less, the widest gap first; a package with no count is at neither end. */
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
        const [high, low] = [ownShare(upper), ownShare(lower)];
        return high > low ? [{ from, to, high, low, gap: high - low }] : [];
      });
    })
    .sort((a, b) => b.gap - a.gap || codeUnitOrder(a.from.package, b.from.package) || codeUnitOrder(a.to.package, b.to.package));
}
