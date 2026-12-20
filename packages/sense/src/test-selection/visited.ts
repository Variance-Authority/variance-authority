// compass: variance-authority.reach.crossings
/**
 * Which path the page was on while each region ran.
 *
 * The page keeps this itself. A driver hears of a navigation after the page
 * has moved, and one test statement can span two paths, so only the page can
 * say which of them a region ran on. The collector empties its log as the path
 * changes, and each drain hands over one part per path, and one with no path
 * where the page cannot say which of the paths beside it the code ran on.
 *
 * A path is the top document's `location.pathname`, under `http:` or `https:`
 * alone. The origin, the query and the hash are never read, so a change of
 * those is no visit. A frame inside the page names no path.
 */

import type { ExecutedModule } from './probes.js';

/** What a page entered while it was on one path. */
export interface PageVisit {
  /** The path as the page had it, with no query or hash; absent for a document that has none, and for code it cannot place. */
  readonly path?: string;
  /** What ran on it; absent where the journal holds one visit, whose modules are the journal's. */
  readonly modules?: readonly ExecutedModule[];
}

/**
 * Source that defines `visits`, for the collector to evaluate where `engine`,
 * `bucket`, `lists` and `realm` are in scope. `visits.take()` empties the log
 * as `{ path, modules }` parts, in the order the page was on them, `path`
 * undefined where the document names none.
 *
 * `currententrychange` runs inside `pushState`, before the line after it. A
 * browser without the Navigation API tells the page of no change, not even of
 * one that was undone, so what ran is a part of its own, with no path, between
 * the path known at the last drain and the one at this drain.
 */
export const VISITED_SOURCE = `
const visits = (() => {
  const here = () => {
    try {
      const { protocol, pathname } = realm.location;
      return realm.parent === realm && (protocol === 'http:' || protocol === 'https:') ? pathname : undefined;
    } catch {
      return undefined;
    }
  };
  const entered = () => lists(engine.take(bucket), true);
  let path = here();
  let left = [];
  const told = typeof realm.navigation?.addEventListener === 'function';
  if (told) {
    realm.navigation.addEventListener('currententrychange', () => {
      const next = here();
      if (next === path) return;
      left.push({ path, modules: entered() });
      path = next;
    });
  }
  return {
    take() {
      const next = here();
      const modules = entered();
      const sure = next === path && (told || path === undefined);
      const parts = sure ? [...left, { path, modules }]
        : modules.length === 0 ? [...left, { path: next, modules }]
        : [...left, { path, modules: [] }, { modules }, { path: next, modules: [] }];
      left = [];
      path = next;
      return parts;
    },
  };
})();
`;
