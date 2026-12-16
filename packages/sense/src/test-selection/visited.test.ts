// compass: variance-authority.reach.crossings
import { createContext, runInContext } from 'node:vm';
import { expect, it } from 'vitest';
import { instrument } from '../instrument/index.js';
import { executionCollectorSource, EXECUTION_GLOBAL, type ExecutionJournal } from './journal.js';

/** A module of one function per number, which nothing calls as it evaluates. */
const PAGE = instrument('globalThis.enter = {\n  0: () => "zero",\n  1: () => "one",\n  2: () => "two",\n};\n', 'shop.js', 'shop.js')!;
/** The ordinal each function's region has, in the order they are written. */
const ORDINALS = PAGE.blocks.flatMap(({ kind }, ordinal) => (kind === 'module' ? [] : [ordinal]));

interface Place {
  readonly protocol?: string;
  readonly pathname: string;
  /** Read by nothing: the record keeps neither. */
  readonly search?: string;
  readonly hash?: string;
}

/** A document at `place` that runs {@link PAGE}. */
function documentAt(place: Place, options: { framed?: boolean; navigation?: boolean; storage?: Map<string, string>; from?: number } = {}) {
  const moved: (() => void)[] = [];
  const left: ((event: { persisted: boolean }) => void)[] = [];
  const storage = options.storage ?? new Map<string, string>();
  const location = { protocol: 'https:', ...place };
  const page = createContext({
    location,
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
      removeItem: (key: string) => void storage.delete(key),
    },
    performance: { timeOrigin: options.from ?? 0, now: () => 5 },
    addEventListener: (event: string, listener: (event: { persisted: boolean }) => void) => {
      if (event === 'pagehide') left.push(listener);
    },
    ...(options.navigation === false ? {} : { navigation: { addEventListener: (_: string, listener: () => void) => void moved.push(listener) } }),
  });
  runInContext(`globalThis.parent = ${options.framed === true ? '{}' : 'globalThis'};`, page);
  runInContext(`{${executionCollectorSource()}}`, page);
  const collector = `globalThis[${JSON.stringify(EXECUTION_GLOBAL)}]`;
  runInContext(PAGE.code, page);
  return {
    enter: (which: number) => runInContext(`enter[${which}]()`, page),
    move: (to: Place) => {
      Object.assign(location, to);
      for (const listener of moved) listener();
    },
    leave: () => left.forEach((listener) => listener({ persisted: false })),
    drain: () => JSON.parse(runInContext(`JSON.stringify(${collector}.drain())`, page)) as ExecutionJournal,
  };
}

/** The functions a list of modules says ran, the module's own region apart. */
const functions = (modules: ExecutionJournal['modules']) => modules.flatMap(({ hits }) => hits.map((hit) => ORDINALS.indexOf(hit))).filter((which) => which >= 0);
/** Each visit's path and the functions that ran on it: the journal's own where it holds one visit. */
const visited = (journal: ExecutionJournal) => journal.visits?.map(({ path, modules }) => [path, functions(modules ?? journal.modules)]);

it('gives what ran before a path change to the path left, and what ran after it to the path entered', () => {
  const page = documentAt({ pathname: '/' });
  page.enter(0);
  page.move({ pathname: '/a' });
  page.enter(1);
  page.move({ pathname: '/b' });
  page.enter(2);
  const drained = page.drain();

  expect(visited(drained)).toEqual([['/', [0]], ['/a', [1]], ['/b', [2]]]);
  expect(functions(drained.modules)).toEqual([0, 1, 2]);
  expect(visited(page.drain())).toEqual([['/b', []]]);
});

it('is on one visit while only the query or the hash changes', () => {
  const page = documentAt({ pathname: '/a', search: '?token=1' });
  page.enter(0);
  page.move({ pathname: '/a', search: '?token=2', hash: '#there' });
  page.enter(1);
  const drained = page.drain();

  expect(visited(drained)).toEqual([['/a', [0, 1]]]);
  expect(JSON.stringify(drained)).not.toMatch(/token|there/u);
});

it('names no path in a frame inside the page, or in a document of no site', () => {
  for (const page of [documentAt({ pathname: '/inside' }, { framed: true }), documentAt({ protocol: 'about:', pathname: 'blank' })]) {
    page.enter(0);
    const drained = page.drain();
    expect(functions(drained.modules)).toEqual([0]);
    expect(drained).not.toHaveProperty('visits');
  }
});

it('gives code to no path where the browser has no Navigation API, and names the path at each drain', () => {
  const page = documentAt({ pathname: '/' }, { navigation: false });
  page.enter(0);
  page.move({ pathname: '/a' });
  page.enter(1);

  expect(visited(page.drain())).toEqual([['/', []], [undefined, [0, 1]], ['/a', []]]);
  // The path is the one it was, and the page may have left it and come back.
  page.enter(2);
  expect(visited(page.drain())).toEqual([['/a', []], [undefined, [2]], ['/a', []]]);
  expect(visited(page.drain())).toEqual([['/a', []]]);
});

it('hands the visits of a document a navigation replaced to the next one, ahead of its own', () => {
  const storage = new Map<string, string>();
  const first = documentAt({ pathname: '/' }, { storage, from: 1000 });
  first.enter(0);
  first.move({ pathname: '/a' });
  first.enter(1);
  first.leave();
  const second = documentAt({ pathname: '/b' }, { storage, from: 1003 });
  second.enter(2);
  const drained = second.drain();

  expect(visited(drained)).toEqual([['/', [0]], ['/a', [1]], ['/b', [2]]]);
  expect(functions(drained.modules)).toEqual([0, 1, 2]);
});
