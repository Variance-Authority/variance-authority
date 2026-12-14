// @vitest-environment jsdom
// Notes away from a build: under an item of the catalog, and on the project's own page.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CatalogItem } from '../catalog.js';
import type { Concern, RaiseConcern } from '../concern-types.js';
import { createReviewClient } from './client.js';
import { ReviewApp } from './review.js';
import type { Route } from './route.js';

const AT = '2026-06-01T10:00:00.000Z';
const NOTE: Concern = {
  id: 4,
  subject: 'story:cart',
  title: 'The empty state we agreed on',
  picture: { id: 'objects/cart', side: 'baseline', held: true },
  evidence: [],
  by: 'marina',
  at: AT,
  state: 'noted',
  events: [{ state: 'noted', by: 'marina', at: AT }],
};
const ITEM: CatalogItem = {
  subject: 'story:cart',
  section: 'none',
  path: [],
  picture: { id: 'objects/cart' },
  notes: 1,
};

let host: HTMLDivElement;
let root: Root;
let asked: string[];
let sent: unknown[];
let went: Route[];

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  asked = [];
  sent = [];
  went = [];
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function open(
  route: Route,
  {
    items = [ITEM],
    notes = () => ({ concerns: [NOTE] }),
    reviewer = 'marina',
    refuse,
  }: {
    readonly items?: readonly CatalogItem[];
    readonly notes?: (url: URL) => object;
    readonly reviewer?: string | null;
    readonly refuse?: string;
  } = {},
): Promise<void> {
  const client = createReviewClient({
    endpoint: 'https://tribunal.example',
    fetch: async (input, init) => {
      const url = new URL(String(input));
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as RaiseConcern;
        sent.push({ to: url.pathname, ...body });
        if (refuse !== undefined) return Response.json({ error: refuse }, { status: 422 });
        const moved = !url.pathname.endsWith('/raise');
        const step = { state: body.state!, by: body.by, at: AT };
        const concern = moved
          ? { ...NOTE, state: step.state, events: [...NOTE.events, step] }
          : { ...NOTE, id: 9, title: body.title, state: step.state, events: [step] };
        return Response.json({ concern });
      }
      asked.push(`${url.pathname}${url.search}`);
      return Response.json(url.pathname === '/review/catalog' ? { items } : notes(url));
    },
  });
  await act(async () => {
    root.render(
      <ReviewApp client={client} reviewer={reviewer ?? undefined} route={route} onNavigate={(to) => went.push(to)} />,
    );
  });
}

const buttons = (): string[] => [...host.querySelectorAll('button')].map((each) => each.textContent ?? '');

const press = (label: string): Promise<void> =>
  act(async () => {
    const button = [...host.querySelectorAll('button')].find((each) => each.textContent === label);
    if (button === undefined) throw new Error(`no button "${label}" among ${buttons().join(', ')}`);
    button.click();
  });

async function write(title: string): Promise<void> {
  const input = host.querySelector<HTMLInputElement>('input[name="title"]')!;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, title);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await press('Save note');
}

describe('notes in the catalog', () => {
  it('says the commit of a note written on the build the item shows', async () => {
    const note = { ...NOTE, build: 'ci-7', commit: 'abc123', picture: { id: 'objects/cart', side: 'after', held: true } };
    await open(
      { page: 'catalog' },
      { items: [{ ...ITEM, picture: { id: 'objects/cart', build: 'ci-7' } }], notes: () => ({ concerns: [note] }) },
    );
    await press('Notes (1)');
    expect(host.querySelector('.va-concern')?.textContent).toContain('raised in ci-7 at abc123');
  });

  it('reads an item\'s notes when they are opened, and takes one on the baseline it shows', async () => {
    await open({ page: 'catalog' });
    expect(asked).toEqual(['/review/catalog']);

    await press('Notes (1)');
    expect(asked.at(-1)).toBe('/review/concerns?subject=story%3Acart');
    expect(host.textContent).toContain(NOTE.title);

    await write('Keep the icon');
    expect(sent).toEqual([
      { to: '/review/concerns/raise', picture: 'objects/cart', subject: 'story:cart', title: 'Keep the icon', by: 'marina', state: 'noted' },
    ]);
    expect(host.textContent).toContain('Keep the icon');
    expect(buttons()).toContain('Notes (2)');
    await press('Open as a concern');
    expect(buttons()).toContain('Notes (2)');
  });

  it('takes a note on the build whose picture it shows', async () => {
    await open({ page: 'catalog' }, { items: [{ ...ITEM, picture: { id: 'a', build: 'ci-3' }, notes: 0 }], notes: () => ({ concerns: [] }) });
    await press('Write a note');
    await write('New look');

    expect(sent).toEqual([expect.objectContaining({ build: 'ci-3', picture: 'a' })]);
  });

  it('opens the form again after it was cancelled or saved', async () => {
    const form = (): Element | null => host.querySelector('.va-concern-form');
    await open({ page: 'catalog' }, { items: [{ ...ITEM, notes: 0 }], notes: () => ({ concerns: [] }) });
    await press('Write a note');
    await press('Cancel');
    expect(host.querySelector('[aria-expanded="true"]')).toBeNull();
    await press('Write a note');
    expect(form()).not.toBeNull();

    await write('First');
    expect(form()).toBeNull();
    await press('Write a note');
    expect(form()).not.toBeNull();
    expect(host.textContent).toContain('First');
  });

  it('shows the notes of an item with no picture, and offers no form', async () => {
    const { picture: _, ...bare } = ITEM;
    await open({ page: 'catalog' }, { items: [bare, { ...bare, subject: 'unwritten', notes: 0 }] });

    expect(buttons()).not.toContain('Write a note');
    await press('Notes (1)');
    expect(host.textContent).toContain(NOTE.title);
    expect(host.querySelector('.va-concern-form')).toBeNull();
  });

  it('lets somebody who may only read open the notes, and write none', async () => {
    await open({ page: 'catalog' }, { items: [ITEM, { ...ITEM, subject: 'unwritten', notes: 0 }], reviewer: null });

    expect(buttons()).not.toContain('Write a note');
    await press('Notes (1)');
    expect(host.textContent).toContain(NOTE.title);
    expect(host.querySelector('.va-concern-form')).toBeNull();
  });
});

describe('the notes page', () => {
  const titles = (): string[] => [...host.querySelectorAll('[data-note] header b')].map((each) => each.textContent ?? '');

  it('lists the newest first, and older ones after them', async () => {
    const note = (id: number): Concern => ({ ...NOTE, id, title: `Note ${id}` });
    await open(
      { page: 'notes' },
      { notes: (url) => (url.searchParams.has('before') ? { concerns: [note(1), note(2)] } : { concerns: [note(3), note(4)], next: 3 }) },
    );
    expect(titles()).toEqual(['Note 4', 'Note 3']);
    await press('Show more');

    expect(asked).toEqual(['/review/concerns?limit=50', '/review/concerns?limit=50&before=3']);
    expect(titles()).toEqual(['Note 4', 'Note 3', 'Note 2', 'Note 1']);
    expect(buttons()).not.toContain('Show more');
  });

  it('asks for what its address searches, and puts a new search in the address', async () => {
    await open({ page: 'notes', query: 'empty', state: 'noted' }, { notes: () => ({ concerns: [] }) });
    expect(asked).toEqual(['/review/concerns?state=noted&query=empty&limit=50']);
    expect(host.textContent).toContain('No note matches.');

    await act(async () => {
      host.querySelector<HTMLInputElement>('input[type="search"]')!.value = ' icon ';
      host.querySelector<HTMLSelectElement>('select[name="state"]')!.value = 'open';
      host.querySelector('form')!.requestSubmit();
    });
    expect(went).toEqual([{ page: 'notes', query: 'icon', state: 'open' }]);
  });

  it('says when nobody has written one', async () => {
    await open({ page: 'notes' }, { notes: () => ({ concerns: [] }) });
    expect(host.textContent).toContain('Nobody has written a note yet.');
  });

  it('takes another note on the same picture, and moves one that turned out to matter', async () => {
    await open({ page: 'notes' });
    await press('Write another on this picture');
    await write('Agreed');
    expect(sent.at(-1)).toMatchObject({ to: '/review/concerns/raise', picture: 'objects/cart', title: 'Agreed' });
    expect(titles()).toEqual(['Agreed', NOTE.title]);

    const older = host.querySelector('[data-note="4"]')!;
    await act(async () => older.querySelector<HTMLButtonElement>('.va-concern button')!.click());
    expect(sent.at(-1)).toEqual({ to: '/review/concerns/4', state: 'open', by: 'marina' });
    expect(older.querySelector('.va-concern-state')?.textContent).toBe('open');
  });

  it('links the build a note was written on, and writes another wherever the picture is kept now', async () => {
    const built: Concern = { ...NOTE, build: 'ci-3', picture: { id: 'a', side: 'before', held: true } };
    await open({ page: 'notes' }, { notes: () => ({ concerns: [built] }) });
    expect(host.querySelector('a[href="/builds/ci-3/subjects/story%3Acart"]')).not.toBeNull();
    await press('Write another on this picture');
    await write('Better before');

    // `ci-3` may have been pushed again without the picture, so the note does not name it.
    expect(sent).toEqual([
      { to: '/review/concerns/raise', picture: 'a', subject: 'story:cart', title: 'Better before', by: 'marina', state: 'noted' },
    ]);
  });

  it('puts the form away when it is cancelled', async () => {
    await open({ page: 'notes' });
    await press('Write another on this picture');
    await press('Cancel');

    expect(host.querySelector('.va-concern-form')).toBeNull();
    expect(buttons()).toContain('Write another on this picture');
    expect(sent).toEqual([]);
  });

  it('keeps an open draft when the note above it is moved', async () => {
    await open({ page: 'notes' });
    await press('Write another on this picture');
    await press('Open as a concern');

    expect(sent).toEqual([{ to: '/review/concerns/4', state: 'open', by: 'marina' }]);
    expect(host.querySelector('.va-concern-form')).not.toBeNull();
  });

  it('keeps what was typed when the service refuses it, and says why', async () => {
    await open({ page: 'notes' }, { refuse: 'It may have been replaced' });
    await press('Write another on this picture');
    await write('Agreed');

    expect(host.textContent).toContain('It may have been replaced');
    expect(host.querySelector<HTMLInputElement>('input[name="title"]')?.value).toBe('Agreed');
  });

  it('says a picture is gone, and offers neither it, its build nor a form', async () => {
    const gone: Concern = { ...NOTE, build: 'ci-3', expired: true, picture: { id: 'a', side: 'after', held: false } };
    await open({ page: 'notes' }, { notes: () => ({ concerns: [gone] }) });

    expect(host.textContent).toContain('Picture no longer kept');
    expect(host.querySelector('[data-note] img, [data-note] a')).toBeNull();
    expect(buttons()).not.toContain('Write another on this picture');
  });

  it('offers no move and no form to somebody who may only read', async () => {
    await open({ page: 'notes' }, { reviewer: null });

    expect(titles()).toEqual([NOTE.title]);
    const offered = [...host.querySelectorAll<HTMLButtonElement>('[data-note] button')].filter((each) => !each.hidden);
    expect(offered).toEqual([]);
  });
});
