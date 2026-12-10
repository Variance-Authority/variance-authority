// @vitest-environment jsdom
// Stepping through the regions a run found, which needs a page that can be clicked.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { SubjectView } from '../review-types.js';
import { createReviewClient } from './client.js';
import { Viewer } from './viewer.js';

const SUBJECT: SubjectView = {
  subject: 'story:card',
  verdict: 'changed',
  because: 'the rendered image differs from the baseline',
  changedPixels: 200,
  size: { width: 400, height: 1000 },
  regions: [
    { x: 100, y: 200, width: 40, height: 20, pixels: 100, cause: true },
    { x: 300, y: 800, width: 20, height: 40, pixels: 100, cause: false },
  ],
  has: { before: true, after: true, diff: true },
  approvable: true,
  decision: null,
};

let host: HTMLDivElement;
let root: Root;
let scrolled: (ScrollToOptions | undefined)[];
const unscrolled = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTo');

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  scrolled = [];
  // jsdom has no scrolling, and lays nothing out: the pane is 0 × 0, so a region's centre is where it scrolls to.
  Element.prototype.scrollTo = ((to?: ScrollToOptions) => scrolled.push(to)) as typeof Element.prototype.scrollTo;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  if (unscrolled === undefined) delete (Element.prototype as { scrollTo?: unknown }).scrollTo;
  else Object.defineProperty(Element.prototype, 'scrollTo', unscrolled);
});

const press = (label: string): void =>
  act(() => [...host.querySelectorAll('button')].find((each) => each.textContent === label)!.click());
const place = (): string | undefined => host.querySelector('.va-steps .va-num')?.textContent ?? undefined;
const open = (subject: SubjectView): Promise<void> =>
  act(async () => root.render(<Viewer client={createReviewClient({ endpoint: 'https://tribunal.example' })} build="ci-1" subject={subject} />));

it('brings each region to the middle at its own size, and goes round at either end', async () => {
  await open(SUBJECT);
  const zoom = (): string | undefined => host.querySelector('.va-zooms .va-current')?.textContent ?? undefined;
  expect([place(), zoom()]).toEqual(['— / 2', 'fit']);

  press('›');
  expect([place(), zoom()]).toEqual(['1 / 2', '1×']);
  expect(scrolled.at(-1)).toMatchObject({ left: 120, top: 210 });

  press('‹');
  expect(place()).toBe('2 / 2');
  expect(scrolled.at(-1)).toMatchObject({ left: 310, top: 820 });

  press('›');
  expect(place()).toBe('1 / 2');
});

it('goes to no region when the run recorded no size to place it in', async () => {
  const { size: _size, ...unsized } = SUBJECT;
  await open(unsized);
  const before = scrolled.length;
  press('›');

  expect(place()).toBe('— / 2');
  expect(scrolled).toHaveLength(before);
});
