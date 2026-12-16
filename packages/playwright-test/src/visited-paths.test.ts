// compass: variance-authority.reach.crossings
import { EventEmitter } from 'node:events';
import type { BrowserContext } from '@playwright/test';
import type { EvaluatingPage, ExecutionJournal } from '@variance-authority/sense/journal';
import { expect, it } from 'vitest';
import { visitedPaths } from './visited-paths.js';

type Part = readonly [path: string | undefined, ...hits: number[]];

const ran = (hits: readonly number[]) => (hits.length === 0 ? [] : [{ id: 'shop.js', hits, shared: [], again: [] }]);
/** What a collector answers: one part for each path the page was on since the last drain. */
const answer = (...parts: Part[]): ExecutionJournal => ({
  instrumentation: 'fixture',
  modules: ran(parts.flatMap(([, ...hits]) => hits)),
  visits: parts.length === 1 ? [{ path: parts[0]![0]! }] : parts.map(([path, ...hits]) => ({ ...(path === undefined ? {} : { path }), modules: ran(hits) })),
});

/** A page at `url`, that `goes` where a test sends it as the browser would report it. */
function pageAt(url: string) {
  let at = url;
  const events = new EventEmitter();
  const frame = { url: () => at, parentFrame: () => null };
  const page = Object.assign(events, { mainFrame: () => frame });
  return { page, frame: frame as unknown as EvaluatingPage, goes: (...urls: string[]) => { for (const to of urls) { at = to; events.emit('framenavigated', frame); } } };
}

function caseOf(...pages: readonly ReturnType<typeof pageAt>[]) {
  const paths = visitedPaths();
  const context = Object.assign(new EventEmitter(), { pages: () => pages.map(({ page }) => page) });
  const stop = paths.follow('case', context as unknown as BrowserContext);
  return {
    context,
    stop,
    paths,
    /** One drain: sent, then whatever `meanwhile` does, then answered. */
    drain: ({ frame }: { frame: EvaluatingPage }, journal: ExecutionJournal | undefined, meanwhile = () => {}) => {
      const answered = paths.draining('case', frame);
      meanwhile();
      answered(journal);
    },
    read: () => paths.of('case')?.map(({ path, modules }) => [path, ...modules.flatMap(({ hits }) => hits)]),
  };
}

it('holds a page to one visit while it stays on one path, and opens another when it comes back', () => {
  const page = pageAt('https://shop.test/?token=secret');
  const { drain, read } = caseOf(page);
  drain(page, answer(['/', 2]));
  page.goes('https://shop.test/#there', 'https://shop.test/a');
  drain(page, answer(['/', 0], ['/a', 1]));
  page.goes('https://shop.test/');
  drain(page, answer(['/', 3]));

  expect(read()).toEqual([['/', 0, 2], ['/a', 1], ['/', 3]]);
});

it('keeps two pages of one case on visits of their own, in the order the browser opened them', () => {
  const [one, two] = [pageAt('http://shop.test/a'), pageAt('http://shop.test/b')];
  const { context, drain, read } = caseOf(one);
  context.emit('page', two.page);
  drain(two, answer(['/b', 1]));
  drain(one, answer(['/a', 0]));
  drain(two, answer(['/b', 2]));

  expect(read()).toEqual([['/a', 0], ['/b', 1, 2]]);
});

it('gives the code of a replaced document to the path it was on, whenever the next document hands it over', () => {
  const page = pageAt('http://shop.test/');
  const { drain, read } = caseOf(page);
  page.goes('http://shop.test/b');
  // The next document's collector has not run yet.
  drain(page, undefined);
  drain(page, answer(['/', 0], ['/b', 1]));
  // A reload: two documents, one stay.
  page.goes('http://shop.test/b');
  drain(page, answer(['/b', 2], ['/b', 3]));

  expect(read()).toEqual([['/', 0], ['/b', 1, 2, 3]]);
});

it('names the paths no drain saw, with no code', () => {
  const page = pageAt('http://shop.test/');
  const { drain, read } = caseOf(page);
  page.goes('http://shop.test/login', 'http://accounts.test/authorize', 'about:blank', 'http://shop.test/callback');
  drain(page, answer(['/callback', 4]));

  expect(read()).toEqual([['/'], ['/login'], ['/authorize'], ['/callback', 4]]);
});

it('gives code to no visit where it fits two', () => {
  const page = pageAt('http://shop.test/');
  const { drain, read } = caseOf(page);
  page.goes('http://shop.test/a', 'http://shop.test/', 'http://shop.test/b');
  drain(page, answer(['/', 0], ['/b', 1]));

  expect(read()).toEqual([['/'], ['/a'], ['/'], ['/b', 1]]);
});

it('gives code the page could not place to the one path the page was on, and to none where it moved', () => {
  const page = pageAt('http://shop.test/');
  const { drain, read } = caseOf(page);
  drain(page, answer(['/'], [undefined, 0], ['/']));
  page.goes('http://shop.test/a', 'http://shop.test/');
  // Away and back: the page alone would say it never moved.
  drain(page, answer(['/'], [undefined, 1], ['/']));

  expect(read()).toEqual([['/', 0], ['/a'], ['/']]);
});

it('adds no visit, and gives no code, from an answer the browser has not reported a path for', () => {
  const page = pageAt('http://shop.test/');
  const { drain, read } = caseOf(page);
  drain(page, answer(['/', 0], ['/a', 1]));
  page.goes('http://shop.test/a');
  drain(page, answer(['/a', 2]));

  expect(read()).toEqual([['/'], ['/a', 2]]);
});

it('gives a page that moved as it was drained the code of both sides', () => {
  const page = pageAt('http://shop.test/');
  const { drain, read } = caseOf(page);
  drain(page, answer(['/', 0], ['/a', 1]), () => page.goes('http://shop.test/a'));

  expect(read()).toEqual([['/', 0], ['/a', 1]]);
});

it('gives a path none of what ran only while its modules evaluated', () => {
  const page = pageAt('http://shop.test/');
  const { drain, paths } = caseOf(page);
  drain(page, { instrumentation: 'fixture', modules: [{ id: 'shop.js', hits: [0, 1, 2], shared: [0, 1], again: [1] }], visits: [{ path: '/' }] });

  expect(paths.of('case')).toEqual([{ path: '/', modules: [{ id: 'shop.js', hits: [1, 2] }] }]);
});

it('names no path for a frame inside a page, a page of no site, or a page it no longer follows', () => {
  const page = pageAt('about:blank');
  const { drain, read, stop } = caseOf(page);
  const inside = { url: () => 'http://shop.test/inside', parentFrame: () => ({}) } as unknown as EvaluatingPage;
  page.page.emit('framenavigated', inside);
  drain({ frame: inside }, { instrumentation: 'fixture', modules: ran([1]) });
  stop();
  page.goes('http://shop.test/');

  expect(read()).toEqual([]);
  expect(visitedPaths().of('a case never followed')).toBeUndefined();
});
