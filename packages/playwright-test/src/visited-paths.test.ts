// compass: variance-authority.reach.crossings
import type { EvaluatingPage, ExecutionJournal } from '@variance-authority/sense/journal';
import { expect, it } from 'vitest';
import { visitedPaths } from './visited-paths.js';

type Visits = NonNullable<ExecutionJournal['visits']>;
const at = (url: string, parent: object | null = null) => ({ url: () => url, parentFrame: () => parent }) as unknown as EvaluatingPage;
const ran = (...hits: number[]) => [{ id: 'shop.js', hits, shared: [], again: [] }];
const drained = (visits: Visits | undefined, modules = ran()): ExecutionJournal =>
  ({ instrumentation: 'fixture', modules, ...(visits === undefined ? {} : { visits }) });
const read = (paths: ReturnType<typeof visitedPaths>, key = 'case') =>
  paths.of(key)?.map(({ path, modules }) => [path, modules.flatMap(({ hits }) => hits)]);

it('holds a page to one visit while its drains stay on one path, and opens another when it comes back', () => {
  const paths = visitedPaths();
  const page = at('http://shop.test/');
  paths.note('case', page, drained([{ path: '/' }], ran(2)));
  paths.note('case', page, drained([{ path: '/', modules: ran(0) }, { path: '/a', modules: ran(1) }], ran(0, 1)));
  paths.note('case', page, drained([{ path: '/' }], ran(3)));

  expect(read(paths)).toEqual([['/', [0, 2]], ['/a', [1]], ['/', [3]]]);
});

it('keeps two pages of one case, and two cases, on visits of their own', () => {
  const paths = visitedPaths();
  const [one, two] = [at('http://shop.test/a'), at('http://shop.test/b')];
  paths.note('case', one, drained([{ path: '/a' }], ran(0)));
  paths.note('case', two, drained([{ path: '/b' }], ran(1)));
  paths.note('case', one, drained([{ path: '/a' }], ran(2)));
  paths.note('next', one, drained([{ path: '/a' }], ran(3)));

  expect(read(paths)).toEqual([['/a', [0, 2]], ['/b', [1]]]);
  expect(read(paths, 'next')).toEqual([['/a', [3]]]);
});

it('gives a path none of what ran only while its modules evaluated', () => {
  const paths = visitedPaths();
  paths.note('case', at('http://shop.test/'), drained([{ path: '/' }], [{ id: 'shop.js', hits: [0, 1, 2], shared: [0, 1], again: [1] }] as never));

  expect(read(paths)).toEqual([['/', [1, 2]]]);
});

it('names the browser\'s path, without query or hash, for a page whose application has no collector', () => {
  const paths = visitedPaths();
  paths.note('case', at('https://shop.test/orders/4711?token=secret#there'), undefined);

  expect(paths.of('case')).toEqual([{ path: '/orders/4711', modules: [] }]);
});

it('names no path for a frame inside a page, or a page of no site', () => {
  const paths = visitedPaths();
  paths.note('case', at('https://shop.test/inside', {}), undefined);
  paths.note('case', at('about:blank'), undefined);
  paths.note('case', at('https://shop.test/inside', {}), drained(undefined, ran(1)));

  expect(paths.of('case')).toBeUndefined();
});
