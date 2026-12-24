// @vitest-environment jsdom
// The catalog page: what it files where, what it asks for next, and what it
// says when a picture or an answer is not there.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CatalogItem, CatalogPage } from '../catalog.js';
import { createReviewClient } from './client.js';
import { ReviewApp } from './review.js';
import { parseRoute, type Route } from './route.js';

const STORY: CatalogItem = {
  subject: 'story:shop-card--sale',
  section: 'story',
  path: ['Shop', 'Card'],
  origin: { kind: 'story', title: 'Shop/Card', name: 'On sale', file: 'src/Card.stories.tsx' },
  latest: { build: 'ci-7', branch: 'main', at: '2026-06-01T10:00:00.000Z', verdict: 'unchanged' },
  picture: { id: 'objects/card', build: 'ci-7' },
  notes: 0,
};
const ROUTE: CatalogItem = {
  subject: 'cart',
  section: 'route',
  path: ['checkout', 'cart'],
  origin: { kind: 'route', address: 'https://shop.example/checkout/cart' },
  notes: 0,
};
const SCRIPT: CatalogItem = {
  subject: 'odd',
  section: 'route',
  path: ['odd'],
  origin: { kind: 'route', address: 'javascript:alert(1)' },
  notes: 0,
};
const TEST: CatalogItem = {
  subject: 'test:total',
  section: 'file',
  path: ['test', 'cart', 'total.test.ts'],
  origin: { file: 'test/cart/total.test.ts', name: 'adds tax' },
  notes: 0,
};
const BARE: CatalogItem = { subject: 'bare', section: 'none', path: [], notes: 0 };

let host: HTMLDivElement;
let root: Root;
let asked: string[];
let went: Route[];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  asked = [];
  went = [];
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function open(
  answer: (url: URL) => CatalogPage | Promise<CatalogPage>,
  route: Route = { page: 'catalog' },
): Promise<void> {
  const client = createReviewClient({
    endpoint: 'https://tribunal.example',
    fetch: async (input) => {
      const url = new URL(String(input));
      asked.push(`${url.pathname}${url.search}`);
      return Response.json(await answer(url));
    },
  });
  await act(async () => {
    root.render(<ReviewApp client={client} route={route} onNavigate={(to) => went.push(to)} />);
  });
}

/** The folders an item is drawn under, outermost first. */
function under(subject: string): string[] {
  const folders: string[] = [];
  let at = host.querySelector(`[data-subject="${subject}"]`)?.closest('details');
  while (at) {
    folders.unshift(at.querySelector('summary')?.firstChild?.textContent ?? '');
    at = at.parentElement?.closest('details');
  }
  return folders;
}

const press = (label: string): Promise<void> =>
  act(async () => {
    [...host.querySelectorAll('button')].find((each) => each.textContent === label)?.click();
  });

describe('the catalog page', () => {
  it('draws a story under its title, a route under its path, a test under its directories, and the rest apart', async () => {
    await open(() => ({ items: [STORY, ROUTE, TEST, BARE] }));

    expect(under(STORY.subject)).toEqual(['Stories', 'Shop / Card']);
    expect(under(ROUTE.subject)).toEqual(['Routes', 'checkout / cart']);
    expect(under(TEST.subject)).toEqual(['Files', 'test / cart / total.test.ts']);
    expect(under(BARE.subject)).toEqual(['No known origin']);
    const card = host.querySelector(`[data-subject="${STORY.subject}"]`);
    expect(card?.textContent).toContain('On sale');
    expect(card?.querySelector('a[href="/builds/ci-7/subjects/story%3Ashop-card--sale"]')).not.toBeNull();
  });

  it('links a route to its address, and only an address a browser can open as a page', async () => {
    await open(() => ({ items: [ROUTE, SCRIPT] }));

    expect(host.querySelector('a[href="https://shop.example/checkout/cart"]')).not.toBeNull();
    expect(host.querySelector('a[href^="javascript"]')).toBeNull();
    expect([...host.querySelectorAll('code')].map((code) => code.textContent)).toContain('javascript:alert(1)');
  });

  it('shows the picture an item names, and says so where none is kept', async () => {
    await open(() => ({ items: [STORY, BARE] }));

    expect(host.querySelector('img')?.getAttribute('src')).toBe(
      'https://tribunal.example/review/catalog/picture?subject=story%3Ashop-card--sale&picture=objects%2Fcard',
    );
    expect(host.querySelector('[data-subject="bare"] .va-shelf-picture')?.textContent).toBe('No picture. The reason is unknown.');
  });

  it.each([
    [{ because: 'elsewhere' }, 'No picture here. This project keeps its baselines somewhere else.'],
    [{ because: 'expired', build: 'ci-3' }, 'Picture expired with build ci-3.'],
    [{ because: 'not-sent' }, 'No picture. The run sent no new one.'],
    [{ because: 'unknown' }, 'No picture. The reason is unknown.'],
  ] as const)('prints why there is no picture in its place: %j', async (missing, said) => {
    await open(() => ({ items: [{ ...BARE, missing }] }));
    expect(host.querySelector('.va-shelf-picture')?.textContent).toBe(said);
  });

  it('starts a comparison from the picture it shows, and offers none without one', async () => {
    const accepted: CatalogItem = { ...STORY, subject: 'accepted', picture: { id: 'b' } };
    await open(() => ({ items: [STORY, accepted, BARE] }));

    const links = [...host.querySelectorAll('a')].filter((each) => each.textContent === 'Compare');
    expect(links.map((each) => parseRoute(each.getAttribute('href')!))).toEqual([
      { page: 'compare', a: { subject: STORY.subject, picture: 'objects/card', from: 'after:ci-7' } },
      { page: 'compare', a: { subject: 'accepted', picture: 'b' } },
    ]);
  });

  it('says where a picture is from when the latest build did not keep it', async () => {
    const other = (subject: string, picture: CatalogItem['picture']): CatalogItem => ({ ...STORY, subject, picture: picture! });
    await open(() => ({ items: [STORY, other('older', { id: 'a', build: 'ci-3' }), other('accepted', { id: 'b' }), other('approved', { id: 'c', sameAs: 'ci-2' })] }));

    const said = (subject: string): string => host.querySelector(`[data-subject="${subject}"]`)?.textContent ?? '';
    expect(said(STORY.subject)).not.toContain('Picture');
    expect(said('older')).toContain('Picture from ci-3');
    expect(said('accepted')).toMatch(/Picture is the baseline(?!,)/);
    expect(said('approved')).toContain('Picture is the baseline, the same as in ci-2');
  });

  it('adds the next page to the tree it has, and stops offering one at the end', async () => {
    const second: CatalogItem = { ...STORY, subject: 'story:shop-card--plain', origin: { ...STORY.origin, name: 'Plain' } };
    await open((url) => (url.searchParams.has('after') ? { items: [second] } : { items: [STORY], next: '["a","b"]' }));
    await press('Show more');

    expect(asked).toEqual(['/review/catalog', '/review/catalog?after=%5B%22a%22%2C%22b%22%5D']);
    expect(host.querySelectorAll('[data-subject]')).toHaveLength(2);
    expect(under(second.subject)).toEqual(['Stories', 'Shop / Card']);
    expect(host.textContent).not.toContain('Show more');
  });

  it('asks for what its address searches, and puts a new search in the address', async () => {
    await open(() => ({ items: [] }), { page: 'catalog', query: 'price tag' });

    expect(asked).toEqual(['/review/catalog?query=price+tag']);
    expect(host.textContent).toContain('Nothing matches');
    const input = host.querySelector<HTMLInputElement>('input[type="search"]');
    expect(input?.value).toBe('price tag');
    await act(async () => {
      if (input !== null) input.value = ' card ';
      host.querySelector('form')?.requestSubmit();
    });
    expect(went).toEqual([{ page: 'catalog', query: 'card' }]);
  });

  it('never shows the answer to a search the reader has left', async () => {
    let late: (page: CatalogPage) => void = () => undefined;
    const answer = (url: URL): CatalogPage | Promise<CatalogPage> =>
      url.searchParams.get('query') === 'slow' ? new Promise((done) => (late = done)) : { items: [BARE] };
    await open(answer, { page: 'catalog', query: 'slow' });
    await open(answer, { page: 'catalog', query: 'bare' });
    await act(async () => late({ items: [STORY] }));

    expect([...host.querySelectorAll('[data-subject]')].map((each) => each.getAttribute('data-subject'))).toEqual(['bare']);
  });

  it('says how far back builds are kept', async () => {
    await open(() => ({ items: [STORY], buildsSince: '2026-05-04T10:00:00.000Z' }));
    expect(host.querySelector('time')?.getAttribute('dateTime')).toBe('2026-05-04T10:00:00.000Z');

    await open(() => ({ items: [BARE] }), { page: 'catalog', query: 'bare' });
    expect(host.textContent).toContain('No build is kept here');
  });

  it('reports a catalog it could not load, and keeps what it has when only the next page failed', async () => {
    let up = false;
    await open((url) => {
      if (!up || url.searchParams.has('after')) throw new Error('upstream is down');
      return { items: [STORY], next: '["a","b"]' };
    });
    expect(host.textContent).toContain('upstream is down');
    expect(host.textContent).not.toContain('Nothing');

    up = true;
    await press('retry');
    await press('Show more');
    expect(host.querySelectorAll('[data-subject]')).toHaveLength(1);
    expect(host.textContent).toContain('upstream is down');
  });
});
