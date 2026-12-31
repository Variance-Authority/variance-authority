// @vitest-environment jsdom

import { Suspense, act, createElement as h, use } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { reactAdapter } from './index.js';

const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  await act(async () => root.unmount());
  container.remove();
});

/** Renders, then lets the adapter wait outside `act`, as it does on a page. */
async function render(element: React.ReactNode): Promise<void> {
  await act(async () => root.render(element));
  environment.IS_REACT_ACT_ENVIRONMENT = false;
}

function Price() {
  return h('b', null, '12');
}

function Stuck({ promise }: { promise: Promise<string> }) {
  return h('span', null, use(promise));
}

describe('a page React rendered', () => {
  it('is mounted and settled, and its nodes name their component', async () => {
    await render(h(Price));
    const react = reactAdapter();

    expect(await react.mounted(container, { subjectId: 'cart' })).toEqual({ present: true, diagnostics: [] });
    const look = react.settled(container, { subjectId: 'cart' });
    expect(look).toMatchObject({ present: true, pending: false, final: true });
    expect(look.refusal(0)).toContain('`cart` is declared as a loading-state capture');
    const readers = react.readers({});
    expect(readers.provenanceOf(container.querySelector('b')!)?.createdBy).toBe('Price');
  });

  it('is pending while a boundary shows its fallback, and says why it cannot be recorded as finished', async () => {
    const promise = new Promise<string>(() => {});
    await render(h(Suspense, { fallback: h('i', null, 'loading') }, h(Stuck, { promise })));
    const react = reactAdapter();

    const look = react.settled(container, { subjectId: 'cart' });
    expect(look).toMatchObject({ present: true, pending: true, final: false });
    expect(look.refusal(40)).toMatch(/`cart`.*still waiting.*after 40ms/s);
  });
});

describe('a node inside HTML a React component set', () => {
  it('is present to both waits', async () => {
    await render(h('section', { dangerouslySetInnerHTML: { __html: '<p>raw</p>' } }));
    const raw = container.querySelector('p')!;
    const react = reactAdapter();

    expect((await react.mounted(raw, { subjectId: 'cart' })).present).toBe(true);
    expect(react.settled(raw, { subjectId: 'cart' }).present).toBe(true);
  });
});

describe('a page React did not render', () => {
  it('is not present, is not refused, and says why it names no component', async () => {
    const plain = document.createElement('main');
    document.body.appendChild(plain);
    const mounting = await reactAdapter().mounted(plain, {
      subjectId: 'cart',
      outstanding: async () => false,
    });
    plain.remove();

    expect(mounting.present).toBe(false);
    expect(mounting.refusal).toBeUndefined();
    expect(mounting.diagnostics.map((note) => note.code)).toEqual(['react-root-absent']);
  });
});

describe('what a reading asks for', () => {
  it('reads wiring unless it is declined, and holdings only when they are asked for', () => {
    const { readers } = reactAdapter();
    expect(Object.keys(readers({})).sort()).toEqual(['portalsOf', 'provenanceOf', 'wiringOf']);
    expect(Object.keys(readers({ wiring: false, holdings: true })).sort()).toEqual([
      'holdingOf',
      'portalsOf',
      'provenanceOf',
    ]);
  });
});
