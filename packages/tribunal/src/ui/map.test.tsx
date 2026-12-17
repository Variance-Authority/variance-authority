// @vitest-environment jsdom
// The map page: what it says of the map published, and what it draws of it.

import type { DrawnMap } from '@variance-authority/report/map';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapAnswer } from '../worker-map.js';
import { createReviewClient } from './client.js';
import { ReviewApp } from './review.js';

const HOSTILE = '<script>globalThis.ran = true</script>';
const MAP: DrawnMap = {
  current: true,
  areas: [],
  roles: ['production'],
  packages: [
    { package: HOSTILE, directory: 'packages/hostile', layer: 2, takes: ['core'] },
    { package: 'core', directory: 'packages/core', layer: 1, takes: [] },
  ],
};
const PUBLISHED: MapAnswer = {
  line: 'main',
  published: { commit: 'abcdef0123456789', committed: '2026-06-01T10:00:00+02:00', map: MAP },
};

let host: HTMLDivElement;
let root: Root;
let asked: string[];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollTo = () => undefined;
  // jsdom lays nothing out, so there is no size to observe.
  vi.stubGlobal('ResizeObserver', class { observe() {} });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  asked = [];
  location.hash = '';
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function open(answer: MapAnswer | { readonly error: string }, line?: string): Promise<string> {
  const client = createReviewClient({
    endpoint: 'https://tribunal.example',
    fetch: async (input) => {
      const url = new URL(String(input));
      asked.push(`${url.pathname}${url.search}`);
      return Response.json(answer, { status: 'error' in answer ? 500 : 200 });
    },
  });
  await act(async () => {
    root.render(<ReviewApp client={client} route={{ page: 'map', ...(line === undefined ? {} : { line }) }} onNavigate={() => undefined} />);
  });
  return host.querySelector('.va-page')!.textContent ?? '';
}

const turnTo = (hash: string): Promise<void> =>
  act(async () => {
    const turned = new Promise((done) => addEventListener('hashchange', done, { once: true }));
    location.hash = hash;
    await turned;
  });

describe('the map page', () => {
  it('draws the published map, and says the commit it is of and when that was made', async () => {
    const said = await open(PUBLISHED);
    expect(asked).toEqual(['/review/map']);
    expect(said).toContain('The packages of main at abcdef01, committed 1 Jun 2026, 08:00 UTC.');
    expect(host.querySelectorAll('svg.map a.box')).toHaveLength(2);
  });

  it('draws a package named as a script as text, in the picture and on its own', async () => {
    await open(PUBLISHED);
    expect(host.querySelector('svg.map')!.textContent).toContain(HOSTILE);
    await turnTo(`package/${encodeURIComponent(HOSTILE)}`);
    expect(host.querySelector('h1.title')!.textContent).toBe(HOSTILE);
    expect(host.querySelector('script')).toBeNull();
    expect(globalThis).not.toHaveProperty('ran');
  });

  it('says none is published, and how to publish one', async () => {
    const said = await open({ line: 'trunk' }, 'trunk');
    expect(asked).toEqual(['/review/map?line=trunk']);
    expect(said).toContain('No map is published for trunk.');
    expect(said).toContain('run variance index and then variance share --publish');
    expect(said).toContain('the build must publish one of those');
    expect(host.querySelector('svg.map')).toBeNull();
    expect(await open({})).toContain('No map is published.A build of the mainline publishes it');
  });

  it('keeps the map of the line it is on when an earlier line answers last', async () => {
    const answers = new Map<string | null, (answer: Response) => void>();
    const client = createReviewClient({
      endpoint: 'https://tribunal.example',
      fetch: (input) => new Promise((resolve) => answers.set(new URL(String(input)).searchParams.get('line'), resolve)),
    });
    for (const line of ['old', 'new']) {
      await act(async () => root.render(<ReviewApp client={client} route={{ page: 'map', line }} onNavigate={() => undefined} />));
    }
    for (const line of ['new', 'old']) await act(async () => answers.get(line)!(Response.json({ line })));
    expect(host.querySelector('.va-page')!.textContent).toContain('No map is published for new.');
  });

  it('says why a published map cannot be read, and not that none is published', async () => {
    const said = await open({ error: 'the map published for mainline main cannot be read: it is not a map' });
    expect(said).toContain('it is not a map');
    expect(said).not.toContain('No map is published');
  });

  it('says a map in a newer format needs a newer deployment', async () => {
    expect(await open({ line: 'main', newer: ['map-v2'] })).toBe(
      'The map of main is published as map-v2, which this deployment cannot read. Deploy a newer Tribunal.',
    );
  });
});
