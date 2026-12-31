// @vitest-environment jsdom
//
// The tap is installed before `react-dom` is imported, for the reason
// `commits.test.tsx` gives.

import { createElement as h, use, useEffect, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { reactAdapter, tapCommits } from './index.js';

const tap = tapCommits();

const { hydrateRoot } = await import('react-dom/client');

/** Renders the server's text once `ready`, then replaces it on the client. */
function Flip({ ready }: { readonly ready: Promise<void> }) {
  use(ready);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return h('main', null, h('p', null, mounted ? 'client' : 'early'));
}

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/** Long enough for React's scheduler to render and commit. */
function ticks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 50));
}

/** The server's markup, hydrated with a shell that holds until `open`. */
async function hydrating(): Promise<{ readonly subject: Element; readonly open: () => void }> {
  const container = document.createElement('div');
  container.innerHTML = '<main><p>early</p></main>';
  document.body.appendChild(container);
  let open!: () => void;
  const ready = new Promise<void>((resolve) => {
    open = resolve;
  });
  const root = hydrateRoot(container, h(Flip, { ready }));
  // Hydration finishes before the unmount: an update to a root still
  // hydrating makes React give up on it.
  cleanups.push(async () => {
    open();
    await ticks();
    root.unmount();
    container.remove();
  });
  await ticks();
  return { subject: container.querySelector('main')!, open };
}

describe('a page the server rendered', () => {
  it('is refused while React has not hydrated it and nothing is arriving to let it', async () => {
    const { subject } = await hydrating();

    const mounting = await reactAdapter({ tap }).mounted(subject, {
      subjectId: 'cart',
      outstanding: async () => false,
    });

    expect(mounting.refusal).toMatch(/`cart` stopped hydrating with 1 of 1 React root\(s\) uncommitted/);
  });

  it('is recorded with a warning when the client changed its markup, naming who did', async () => {
    const { subject, open } = await hydrating();
    open();
    await ticks();

    const mounting = await reactAdapter({ tap }).mounted(subject, { subjectId: 'cart' });

    expect(mounting.refusal).toBeUndefined();
    expect(mounting.diagnostics).toEqual([
      {
        severity: 'warn',
        code: 'hydration-changed-markup',
        message: expect.stringMatching(/`<main><p>early<\/p><\/main>`.*`<main><p>client<\/p><\/main>`.*Flip committed/s),
      },
    ]);
  });
});
