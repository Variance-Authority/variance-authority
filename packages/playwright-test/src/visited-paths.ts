// compass: variance-authority.reach.crossings
/**
 * The page paths each case visited, in order, and what it called on each, as
 * the recorder gathers them from its drains.
 *
 * Sense's collector says in the page which path each region ran on, so a drain
 * that spans two paths is told apart. A page that stays on a path across drains
 * is on one visit. A page whose application carries no collector says nothing,
 * and its visit is the path the browser has for it as it is drained, with no
 * code.
 */

import { enterModules, enteredModules, type EnteredModules, type EvaluatingPage, type ExecutionJournal, type ObservedCase } from '@variance-authority/sense/journal';

export interface VisitedPaths {
  /** Keep the paths one drain of `page` found, for the case `key`; `journal` is absent where the page has no collector. */
  readonly note: (key: string, page: EvaluatingPage, journal: ExecutionJournal | undefined) => void;
  /** What {@link ObservedCase.visits} carries of a case; absent for one whose pages had no path. */
  readonly of: (key: string) => ObservedCase['visits'];
}

interface Visit {
  readonly path: string;
  readonly entered: EnteredModules;
}

/** The visits of every case one worker drains, by the key its cases are held under. */
export function visitedPaths(): VisitedPaths {
  // Two pages of one case are each on a visit of their own, whichever is drained first.
  const cases = new Map<string, { readonly visits: Visit[]; readonly on: WeakMap<object, Visit> }>();
  return {
    note: (key, page, journal) => {
      for (const { path, modules } of journal === undefined ? [{ path: pathOf(page), modules: [] }] : (journal.visits ?? [])) {
        if (path === undefined) continue;
        const held = cases.get(key) ?? { visits: [], on: new WeakMap<object, Visit>() };
        cases.set(key, held);
        let visit = held.on.get(page);
        if (visit?.path !== path) {
          visit = { path, entered: enteredModules() };
          held.visits.push(visit);
          held.on.set(page, visit);
        }
        enterModules(visit.entered, modules ?? journal!.modules);
      }
    },
    // What ran while a module evaluated is no case's own, as in the index.
    of: (key) => cases.get(key)?.visits.map(({ path, entered }) => ({
      path,
      modules: [...entered.plain].filter(([, plain]) => plain.size > 0).map(([id, plain]) => ({ id, hits: [...plain].sort((left, right) => left - right) })),
    })),
  };
}

/** The path the browser has for a page or its main frame, and none for a frame inside one. */
function pathOf(page: EvaluatingPage): string | undefined {
  const driven = page as { readonly url?: () => string; readonly parentFrame?: () => object | null };
  if (typeof driven.url !== 'function' || (driven.parentFrame?.() ?? null) !== null) return undefined;
  const url = driven.url();
  return /^https?:/u.test(url) ? new URL(url).pathname : undefined;
}
