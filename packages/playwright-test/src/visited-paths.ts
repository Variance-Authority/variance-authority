// compass: variance-authority.reach.crossings
/**
 * The page paths each case visited, in order, and what it called on each.
 *
 * Two witnesses, each asked for what it knows. Playwright reports every commit
 * of a page, in order, whether or not the document it opens has a collector, so
 * its events alone make a visit. The collector knows which path each region ran
 * on and nothing of the documents between, so a drain only lays code on visits
 * that are already there.
 *
 * A drain's parts are in the order the page was on them. Where they fit the
 * visits one way, each part's code goes to its visit; a part that fits two is
 * laid on none, and the record shows its code under no path.
 */

import type { BrowserContext, Frame, Page } from '@playwright/test';
import { enterModules, enteredModules, type EnteredModules, type EvaluatingPage, type ExecutionJournal, type ObservedCase } from '@variance-authority/sense/journal';

export interface VisitedPaths {
  /** Hear where the pages of `context` go, for the case `key`, until the function returned is called. */
  readonly follow: (key: string, context: BrowserContext) => () => void;
  /**
   * Called as a drain of `frame` is sent; the function returned takes its
   * answer, absent where the document has no collector, or none yet.
   */
  readonly draining: (key: string, frame: EvaluatingPage) => (journal: ExecutionJournal | undefined) => void;
  /** What {@link ObservedCase.visits} carries of a case; absent for one whose pages had no path. */
  readonly of: (key: string) => ObservedCase['visits'];
}

/** One stay of one page: on a path, or, with none, at an address that is no site's. */
interface Stay {
  readonly path: string | undefined;
  readonly entered: EnteredModules;
}

/** One page's stays, and the first the next drain may still hold code of. */
interface Route {
  readonly stays: Stay[];
  from: number;
}

interface Held {
  /** Every stay on a path, of every page, as the browser reported them. */
  readonly visits: Stay[];
  /** Each page's own, by its main frame. */
  readonly routes: WeakMap<object, Route>;
}

/** The visits of every case one worker drains, by the key its cases are held under. */
export function visitedPaths(): VisitedPaths {
  const cases = new Map<string, Held>();
  return {
    follow: (key, context) => {
      const held: Held = cases.get(key) ?? { visits: [], routes: new WeakMap() };
      cases.set(key, held);
      const arrive = (frame: Frame): void => {
        if (frame.parentFrame() !== null) return;
        const route = held.routes.get(frame) ?? { stays: [], from: 0 };
        held.routes.set(frame, route);
        const path = pathOf(frame);
        if (route.stays.length > 0 && route.stays.at(-1)!.path === path) return;
        const stay = { path, entered: enteredModules() };
        route.stays.push(stay);
        if (path !== undefined) held.visits.push(stay);
      };
      const followed: Page[] = [];
      const onPage = (page: Page): void => {
        followed.push(page);
        arrive(page.mainFrame());
        page.on('framenavigated', arrive);
      };
      context.on('page', onPage);
      for (const page of context.pages()) onPage(page);
      return () => {
        context.off('page', onPage);
        for (const page of followed) page.off('framenavigated', arrive);
      };
    },
    draining: (key, frame) => {
      const route = cases.get(key)?.routes.get(frame);
      if (route === undefined) return () => {};
      // The document that answers is the last one known now, or a later one.
      const known = route.stays.length - 1;
      return (journal) => {
        // The document this one replaced may still hand its journal to a later drain.
        if (journal === undefined) return;
        const parts = journal.visits ?? [];
        const { first, last } = placesOf(parts.map(({ path }) => path), route.stays.map(({ path }) => path), route.from, known);
        for (const [at, { modules }] of parts.entries()) {
          if (first[at] !== undefined && first[at] === last[at]) enterModules(route.stays[first[at]]!.entered, modules ?? journal.modules);
        }
        route.from = first.at(-1) ?? known;
      };
    },
    // What ran while a module evaluated is no case's own, as in the index.
    of: (key) => {
      const visits = cases.get(key)?.visits ?? [];
      return visits.length === 0 ? undefined : visits.map(({ path, entered }) => ({
        path: path!,
        modules: [...entered.plain].filter(([, plain]) => plain.size > 0).map(([id, plain]) => ({ id, hits: [...plain].sort((left, right) => left - right) })),
      }));
    },
  };
}

/**
 * The first and the last stay each of `parts` can be, in order, from the stay
 * `from` on, the last part no earlier than `known`; both empty where they do
 * not fit. A part with no path can be any stay, and two parts can be one: a
 * reload keeps the page on its path.
 */
function placesOf(
  parts: readonly (string | undefined)[],
  stays: readonly (string | undefined)[],
  from: number,
  known: number,
): { readonly first: readonly number[]; readonly last: readonly number[] } {
  const first: number[] = [];
  const last: number[] = [];
  for (const [at, path] of parts.entries()) {
    let place = Math.max(first.at(-1) ?? from, at === parts.length - 1 ? known : from);
    while (place < stays.length && path !== undefined && stays[place] !== path) place += 1;
    if (place >= stays.length) return { first: [], last: [] };
    first.push(place);
  }
  for (const path of [...parts].reverse()) {
    let place = last[0] ?? stays.length - 1;
    while (path !== undefined && stays[place] !== path) place -= 1;
    last.unshift(place);
  }
  return { first, last };
}

/** The path the browser has for a page's main frame, and none at an address that is no site's. */
function pathOf(frame: Frame): string | undefined {
  const url = frame.url();
  return /^https?:/u.test(url) ? new URL(url).pathname : undefined;
}
