// @vitest-environment jsdom
// The page that puts any two kept pictures beside each other: what it draws,
// what it says about each, and what its address opens.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CatalogVersions, KeptPicture } from '../catalog-versions.js';
import type { SubjectView } from '../review-types.js';
import { createReviewClient } from './client.js';
import { ReviewApp } from './review.js';
import { hrefOf, parseRoute, type Compared, type Route } from './route.js';
import { SubjectPanel } from './subject.js';

const CARD = 'story:card--plain';
const DARK = 'story:card--dark';
const CHROMIUM = { renderer: 'playwright', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] };

const kept = (over: Partial<KeptPicture>): KeptPicture => ({
  id: 'p/new',
  from: 'after:ci-2',
  side: 'after',
  build: 'ci-2',
  commit: 'bbbbbbb',
  branch: 'feat/card',
  at: '2026-06-01T11:00:00.000Z',
  renderer: CHROMIUM,
  size: { width: 400, height: 300 },
  ...over,
});
const NEW = kept({});
const OLD = kept({ id: 'p/old', from: 'after:ci-1', build: 'ci-1', commit: 'aaaaaaa', branch: 'main', size: { width: 300, height: 300 } });
const NIGHT = kept({ id: 'p/dark', from: 'baseline:f:', side: 'baseline', renderer: { ...CHROMIUM, engine: 'firefox-140' } });
const { build: _build, commit: _commit, branch: _branch, ...ALONE } = NIGHT;

const CARDS: CatalogVersions = {
  pictures: [NEW, OLD],
  variants: [{ subject: DARK, picture: ALONE }, { subject: 'story:card--bare' }],
};

let host: HTMLDivElement;
let root: Root;
let asked: string[];
let went: Route[];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no scrolling.
  Element.prototype.scrollTo = () => undefined;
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

const answers = (url: URL): CatalogVersions | Promise<CatalogVersions> =>
  url.searchParams.get('subject') === CARD ? CARDS : { pictures: [ALONE], variants: [] };

async function open(
  a: Compared,
  b?: Compared,
  answer: (url: URL) => CatalogVersions | Promise<CatalogVersions> = answers,
): Promise<void> {
  const client = createReviewClient({
    endpoint: 'https://tribunal.example',
    fetch: async (input) => {
      const url = new URL(String(input));
      asked.push(`${url.pathname}${url.search}`);
      if (url.pathname.endsWith('/picture')) return new Response('gone', { status: 404 });
      return Response.json(await answer(url));
    },
  });
  const route: Route = { page: 'compare', a, ...(b === undefined ? {} : { b }) };
  await act(async () => {
    root.render(<ReviewApp client={client} route={parseRoute(hrefOf(route))} onNavigate={(to) => went.push(to)} />);
  });
}

const at = (subject: string, { id, from }: KeptPicture): Compared => ({ subject, picture: id, from });
const said = (side: 'A' | 'B'): string => host.querySelector(`[data-side="${side}"] .va-compared`)?.textContent ?? '';
const drawn = (): (string | null)[] =>
  [...host.querySelectorAll('.va-viewer img')].map((each) => new URL(each.getAttribute('src')!).searchParams.get('picture'));
const modes = (): string[] => [...host.querySelectorAll('.va-modes button')].map((each) => each.textContent ?? '');
const press = (label: string): Promise<void> =>
  act(async () => {
    const button = [...host.querySelectorAll('button')].find((each) => each.textContent === label);
    if (button === undefined) throw new Error(`no button "${label}"`);
    button.click();
  });
const choose = (side: 'A' | 'B', text: string): Promise<void> =>
  act(async () => {
    const select = host.querySelector<HTMLSelectElement>(`[data-side="${side}"] select`)!;
    const option = [...select.options].find((each) => each.textContent?.includes(text));
    if (option === undefined) throw new Error(`no option "${text}"`);
    select.value = option.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });

describe('two kept pictures', () => {
  it('from different builds are drawn in every mode a change is reviewed with', async () => {
    await open(at(CARD, OLD), at(CARD, NEW));

    expect(modes()).toEqual(['wipe', 'blend', 'blink', 'side by side', 'difference']);
    for (const mode of ['wipe', 'blend', 'blink', 'side by side']) {
      await press(mode);
      expect(drawn()).toEqual(['p/old', 'p/new']);
    }
    // One scale: the narrower picture takes its share of the frame that holds both.
    await press('wipe');
    expect(host.querySelector<HTMLElement>('.va-under')?.style.width).toBe('75%');

    await press('difference');
    const read = asked.filter((each) => each.startsWith('/review/catalog/picture'));
    expect(read.map((each) => new URLSearchParams(each.split('?')[1]).get('picture'))).toEqual(['p/old', 'p/new']);
    expect(host.textContent).toContain('could not compute the difference mask');
  });

  it('are two variants as readily, each with its subject, commit, branch and renderer', async () => {
    await open(at(CARD, NEW), at(DARK, NIGHT));

    expect(drawn()).toEqual(['p/new', 'p/dark']);
    for (const part of [CARD, 'ci-2', 'bbbbbbb', 'feat/card', 'chromium@131']) expect(said('A')).toContain(part);
    for (const part of [DARK, 'baseline', 'firefox-140']) expect(said('B')).toContain(part);
  });

  it('carry no verdict, and the page says no policy was run on them', async () => {
    await open(at(CARD, OLD), at(CARD, NEW));
    expect(host.textContent).toContain('No policy was run on this pair');
  });

  it('are laid over each other only once the size of each is known', async () => {
    const { size: _size, ...unsized } = OLD;
    await open(at(CARD, OLD), at(CARD, NEW), () => ({ pictures: [NEW, unsized], variants: [] }));
    expect(modes()).toEqual(['side by side', 'difference']);

    const image = host.querySelector<HTMLImageElement>('img[src*="old"]')!;
    Object.defineProperties(image, { naturalWidth: { value: 300 }, naturalHeight: { value: 300 } });
    await act(async () => void image.dispatchEvent(new Event('load')));
    expect(modes()).toContain('wipe');
  });
});

describe('the address of a pair', () => {
  it('names both sides, so it opens the same pair', async () => {
    await open(at(CARD, OLD), at(CARD, NEW));
    expect(asked.slice(0, 2)).toEqual([
      '/review/catalog/versions?subject=story%3Acard--plain&picture=p%2Fold&from=after%3Aci-1',
      '/review/catalog/versions?subject=story%3Acard--plain&picture=p%2Fnew&from=after%3Aci-2',
    ]);
  });

  it('says which side has expired, and still draws the other', async () => {
    await open({ subject: CARD, picture: 'p/gone', from: 'before:ci-0' }, at(CARD, NEW));

    expect(said('A')).toContain('no longer kept');
    expect(said('A')).toContain('before of ci-0');
    expect(said('B')).toContain('ci-2');
    expect([...host.querySelectorAll('img')].map((each) => each.getAttribute('src'))).toEqual([
      expect.stringContaining('picture=p%2Fnew'),
    ]);
    expect(modes()).toEqual([]);
  });

  it('finds a picture another build still keeps', async () => {
    await open({ subject: CARD, picture: OLD.id, from: 'after:ci-0' }, at(CARD, NEW));
    expect(said('A')).toContain('ci-1');
  });

  it('can name a side of a build without its picture, as the review page does', async () => {
    await open({ subject: CARD, from: 'after:ci-1' }, { subject: CARD, from: 'after:ci-2' });
    expect(drawn()).toEqual(['p/old', 'p/new']);
  });
});

describe('choosing a side', () => {
  it('offers the versions and the variants, and puts the choice in the address', async () => {
    await open(at(CARD, NEW));
    expect(host.textContent).toContain('Choose a picture');

    await choose('B', 'ci-1');
    await choose('B', DARK);
    expect(went).toEqual([
      { page: 'compare', a: at(CARD, NEW), b: at(CARD, OLD) },
      { page: 'compare', a: at(CARD, NEW), b: at(DARK, NIGHT) },
    ]);
    const bare = [...host.querySelectorAll('option')].find((each) => each.textContent?.includes('card--bare'));
    expect(bare?.disabled).toBe(true);
    expect(bare?.textContent).toContain('no picture kept');
  });

  it('adds older builds to the list, and lists a picture once', async () => {
    await open(at(CARD, OLD), undefined, (url) =>
      url.searchParams.has('after') ? { pictures: [OLD], variants: [] } : { ...CARDS, next: '[1,"ci-2"]' },
    );
    await press('Older builds');
    const options = [...host.querySelectorAll('[data-side="A"] option')].filter((each) => each.textContent?.includes('ci-1'));
    expect(options).toHaveLength(1);
    expect(host.textContent).not.toContain('Older builds');
  });

  it('never shows a late answer for a subject that was left', async () => {
    let late: (page: CatalogVersions) => void = () => undefined;
    const answer = (url: URL): CatalogVersions | Promise<CatalogVersions> =>
      url.searchParams.get('subject') === CARD ? new Promise((done) => (late = done)) : answers(url);
    await open(at(CARD, NEW), undefined, answer);
    await open(at(DARK, NIGHT), undefined, answer);
    await act(async () => late(CARDS));
    expect(said('A')).toContain(DARK);
    expect(said('A')).not.toContain('no longer kept');
  });

  it('reports a list it could not read, and never as an expired picture', async () => {
    await open(at(CARD, NEW), undefined, () => {
      throw new Error('upstream is down');
    });
    expect(host.textContent).toContain('upstream is down');
    expect(host.textContent).not.toContain('no longer kept');
  });
});

describe('a subject page', () => {
  const view = (has: SubjectView['has']): SubjectView => ({
    subject: 'story:button',
    verdict: 'changed',
    because: 'the rendered image differs from the baseline',
    changedPixels: 1,
    regions: [],
    has,
    approvable: true,
    decision: null,
  });

  it.each([
    [{ before: true, after: true, diff: true }, ['before:ci-1', 'after:ci-1']],
    [{ before: false, after: true, diff: false }, ['after:ci-1']],
    [{ before: false, after: false, diff: false }, []],
  ])('with %o opens the comparison on the pictures its build has', async (has, sides) => {
    const client = createReviewClient({ endpoint: 'https://tribunal.example', fetch: () => new Promise(() => undefined) });
    await act(async () => {
      root.render(
        <SubjectPanel client={client} reviewer="marina" build="ci-1" subject={view(has)} go={() => undefined} onDecided={() => undefined} />,
      );
    });

    const to = host.querySelector('a[href^="/compare"]')?.getAttribute('href');
    const route = to === null || to === undefined ? undefined : parseRoute(to);
    const named = route?.page === 'compare' ? [route.a, route.b].filter((each) => each !== undefined) : [];
    expect(named).toEqual(sides.map((from) => ({ subject: 'story:button', from })));
  });
});
