// @vitest-environment jsdom
// The page that puts any two kept pictures beside each other: what it draws,
// what it says about each, and what its address opens.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CatalogVersions, KeptPicture } from '../catalog-versions.js';
import type { SubjectView } from '../review-types.js';
import { createReviewClient, type ReviewClient } from './client.js';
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

type Answer = (url: URL) => CatalogVersions | Promise<CatalogVersions>;

const clientOf = (answer: Answer): ReviewClient =>
  createReviewClient({
    endpoint: 'https://tribunal.example',
    fetch: async (input) => {
      const url = new URL(String(input));
      asked.push(`${url.pathname}${url.search}`);
      if (url.pathname.endsWith('/picture')) return new Response('gone', { status: 404 });
      return Response.json(await answer(url));
    },
  });

const open = (a: Compared, b?: Compared, answer: Answer = answers): Promise<void> => show(clientOf(answer), a, b);

async function show(client: ReviewClient, a: Compared, b?: Compared): Promise<void> {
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
    expect(modes()).toEqual(['side by side']);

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

  it.each([
    ['baseline:f:', 'The baseline is no longer kept.'],
    ['baseline:f:wide', 'The baseline “wide” is no longer kept.'],
    ['nowhere', 'This picture is no longer kept.'],
    [undefined, 'This picture is no longer kept.'],
  ])('names what expired from %s', async (from, says) => {
    await open({ subject: CARD, picture: 'p/gone', ...(from === undefined ? {} : { from }) }, at(CARD, NEW));
    expect(said('A')).toContain(says);
  });

  it('finds a picture another build still keeps', async () => {
    await open({ subject: CARD, picture: OLD.id, from: 'after:ci-0' }, at(CARD, NEW));
    expect(said('A')).toContain('ci-1');
  });

  it('never opens what a build holds now in place of the picture it names', async () => {
    await open({ subject: CARD, picture: 'p/first-push', from: 'after:ci-1' }, at(CARD, NEW));
    expect(said('A')).toContain('after of ci-1 is no longer kept');
    expect(modes()).toEqual([]);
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

  it('changes A and keeps B, when there is one', async () => {
    await open(at(CARD, NEW), at(DARK, NIGHT));
    await choose('A', 'ci-1');
    await open(at(CARD, NEW));
    await choose('A', 'ci-1');
    expect(went).toEqual([
      { page: 'compare', a: at(CARD, OLD), b: at(DARK, NIGHT) },
      { page: 'compare', a: at(CARD, OLD) },
    ]);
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

  it('says that older builds are loading, and offers them once', async () => {
    await open(at(CARD, NEW), undefined, (url) =>
      url.searchParams.has('after') ? new Promise(() => undefined) : { ...CARDS, next: '[1,"ci-2"]' },
    );
    await press('Older builds');
    expect(host.querySelector('[data-side="A"] [role="status"]')).not.toBeNull();
    expect(host.textContent).not.toContain('Older builds');
  });

  it('keeps the failure of the subject on the page when an older read fails late', async () => {
    let fail: (why: Error) => void = () => undefined;
    const answer = (url: URL): CatalogVersions | Promise<CatalogVersions> => {
      if (url.searchParams.has('after')) return new Promise((_done, no) => (fail = no));
      if (url.searchParams.get('subject') === CARD) return { ...CARDS, next: '[1,"ci-2"]' };
      throw new Error('dark is down');
    };
    const client = clientOf(answer);
    await show(client, at(CARD, NEW));
    await press('Older builds');
    await show(client, at(DARK, NIGHT));
    await act(async () => fail(new Error('older is down')));
    expect(host.textContent).toContain('dark is down');
    expect(host.textContent).not.toContain('older is down');
  });

  it('is offered from the other side when nothing of its own subject is kept', async () => {
    await open(at(CARD, NEW), { subject: 'story:gone', picture: 'p/gone', from: 'after:ci-0' }, (url) =>
      url.searchParams.get('subject') === CARD ? CARDS : { pictures: [], variants: [] },
    );
    expect(said('B')).toContain('no longer kept');
    await choose('B', 'ci-1');
    expect(went).toEqual([{ page: 'compare', a: at(CARD, NEW), b: at(CARD, OLD) }]);
  });

  it('never shows older builds that arrive after another subject was chosen', async () => {
    let late: (page: CatalogVersions) => void = () => undefined;
    const client = clientOf((url) =>
      url.searchParams.has('after')
        ? new Promise((done) => (late = done))
        : url.searchParams.get('subject') === CARD
          ? { ...CARDS, next: '[1,"ci-2"]' }
          : answers(url),
    );
    await show(client, at(CARD, NEW));
    await press('Older builds');
    await show(client, at(DARK, NIGHT));
    await act(async () => late({ pictures: [OLD] }));
    expect(said('A')).toContain(DARK);
    expect(said('A')).toContain('firefox-140');
  });

  it('asks again for the list that failed, and drops its failure when the reader goes back', async () => {
    let down = true;
    const client = clientOf((url) => {
      if (url.searchParams.get('subject') === CARD) return { ...CARDS, next: '[1,"ci-2"]' };
      if (down) throw new Error('dark is down');
      return answers(url);
    });
    await show(client, at(CARD, NEW));
    await show(client, at(DARK, NIGHT));
    expect(host.textContent).toContain('dark is down');

    await show(client, at(CARD, NEW));
    expect(host.textContent).not.toContain('dark is down');
    expect(host.textContent).toContain('Older builds');

    await show(client, at(DARK, NIGHT));
    down = false;
    await act(async () => host.querySelector<HTMLButtonElement>('[data-side="A"] .va-failure button')!.click());
    expect(asked.at(-1)).toContain('card--dark');
    expect(asked.at(-1)).not.toContain('after=%5B');
    expect(host.textContent).not.toContain('dark is down');
  });

  it('draws a variant from the list it was chosen on while its own is read', async () => {
    const client = clientOf((url) => (url.searchParams.get('subject') === CARD ? CARDS : new Promise(() => undefined)));
    await show(client, at(CARD, NEW));
    await show(client, at(DARK, NIGHT));
    expect(said('A')).toContain('firefox-140');
  });

  it('says what moved in the renderer of a before, or that nothing recorded it', async () => {
    const { renderer: _renderer, ...was } = kept({ id: 'p/was', from: 'before:ci-2', side: 'before' });
    const moved = { ...was, moved: ['engine chromium@130 → chromium@131'] };
    await open(at(CARD, moved), undefined, () => ({ pictures: [moved], variants: [] }));
    expect(said('A')).toContain('renderer differs from the after: engine chromium@130 → chromium@131');
    await open(at(CARD, was), undefined, () => ({ pictures: [was], variants: [] }));
    expect(said('A')).toContain('renderer not recorded');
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
  const view = (pictures: SubjectView['pictures']): SubjectView => ({
    subject: 'story:button',
    verdict: 'changed',
    because: 'the rendered image differs from the baseline',
    changedPixels: 1,
    regions: [],
    has: { before: pictures?.before !== undefined, after: pictures?.after !== undefined, diff: false },
    ...(pictures === undefined ? {} : { pictures }),
    approvable: true,
    decision: null,
  });

  it.each([
    [{ before: 'p/old', after: 'p/new' }, [['p/old', 'before:ci-1'], ['p/new', 'after:ci-1']]],
    [{ after: 'p/new' }, [['p/new', 'after:ci-1']]],
    [undefined, []],
  ])('with %o opens the comparison on the very pictures it shows', async (pictures, sides) => {
    const client = createReviewClient({ endpoint: 'https://tribunal.example', fetch: () => new Promise(() => undefined) });
    await act(async () => {
      root.render(
        <SubjectPanel client={client} reviewer="marina" build="ci-1" subject={view(pictures)} go={() => undefined} onDecided={() => undefined} />,
      );
    });

    const to = host.querySelector('a[href^="/compare"]')?.getAttribute('href');
    const route = to === null || to === undefined ? undefined : parseRoute(to);
    const named = route?.page === 'compare' ? [route.a, route.b].filter((each) => each !== undefined) : [];
    expect(named).toEqual(sides.map(([picture, from]) => ({ subject: 'story:button', picture, from })));
  });
});
