// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ReviewClient } from './client.js';
import { ReviewApp } from './review.js';
import { hrefOf, type Route } from './route.js';

/**
 * A reader who opens a link to any page can reach every other page from it. The
 * client answers nothing, so each page is seen in the state where a reader needs
 * the way out most.
 */
const SILENT = new Proxy({}, {
  get: (_, name) =>
    name === 'pictureUrl' || name === 'imageUrl' ? () => '' : () => Promise.reject(new Error('answered 503')),
}) as ReviewClient;

const EVERY_PAGE = [
  ['Builds', '/'],
  ['Catalog', '/catalog'],
  ['Map', '/map'],
  ['Notes', '/notes'],
  ['Changelog', '/changelog'],
];

/** Each page, the link it is under, and what a screen reader is told of that link. */
const PAGES: readonly (readonly [Route, string, 'page' | 'true'])[] = [
  [{ page: 'builds' }, 'Builds', 'page'],
  [{ page: 'build', build: 'ci-7' }, 'Builds', 'true'],
  [{ page: 'change', build: 'ci-7', change: 'Card' }, 'Builds', 'true'],
  [{ page: 'subject', build: 'ci-7', subject: 'story:card' }, 'Builds', 'true'],
  [{ page: 'run', build: 'ci-7' }, 'Builds', 'true'],
  [{ page: 'catalog' }, 'Catalog', 'page'],
  [{ page: 'compare', a: { subject: 'story:card' } }, 'Catalog', 'true'],
  [{ page: 'map' }, 'Map', 'page'],
  [{ page: 'notes' }, 'Notes', 'page'],
  [{ page: 'changelog' }, 'Changelog', 'page'],
];

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const at = (route: Route, went: Route[] = []): Promise<void> =>
  act(async () => {
    root.render(
      <ReviewApp client={SILENT} signIn="/auth/login" route={route} onNavigate={(to) => went.push(to)} />,
    );
  });

const links = (): HTMLAnchorElement[] => [...host.querySelectorAll<HTMLAnchorElement>('.va-site nav a')];
const offered = (): (string | null)[][] => links().map((link) => [link.textContent, link.getAttribute('href')]);
const current = (): (string | null)[][] =>
  links()
    .filter((link) => link.hasAttribute('aria-current'))
    .map((link) => [link.textContent, link.getAttribute('aria-current')]);

describe('the bar over every page', () => {
  it.each(PAGES.map(([route, under, said]) => [hrefOf(route), route, under, said] as const))(
    'links to every page from %s, and marks the one it is under',
    async (address, route, under, said) => {
      await at(route);

      expect(offered()).toEqual(EVERY_PAGE);
      expect(current()).toEqual([[under, said]]);
      expect(host.querySelector('.va-site a[href^="/auth/login"]')?.getAttribute('href')).toBe(
        `/auth/login?return=${encodeURIComponent(address)}`,
      );
    },
  );

  it('stays where it was when the page under it changes', async () => {
    await at({ page: 'map' });
    const bar = host.querySelector('.va-site');
    await at({ page: 'build', build: 'ci-7' });

    expect(bar).not.toBeNull();
    expect(host.querySelector('.va-site')).toBe(bar);
  });

  it('navigates in place', async () => {
    const went: Route[] = [];
    await at({ page: 'changelog' }, went);
    await act(async () => links().find((link) => link.textContent === 'Map')?.click());

    expect(went).toEqual([{ page: 'map' }]);
  });

  it('links to every page from an address it does not answer, with none of them current', async () => {
    window.history.replaceState(null, '', '/nowhere/at/all');
    try {
      await act(async () => root.render(<ReviewApp client={SILENT} signIn="/auth/login" />));
    } finally {
      window.history.replaceState(null, '', '/');
    }

    expect(offered()).toEqual(EVERY_PAGE);
    expect(current()).toEqual([]);
    // Signing in there returns to the builds: the address itself leads nowhere.
    expect(host.querySelector('.va-site a[href^="/auth/login"]')?.getAttribute('href')).toBe('/auth/login?return=%2F');
  });
});
