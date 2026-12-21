// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { RenderIdentity } from '@variance-authority/core/format';
import type { Flakiness } from '@variance-authority/history';
import type { BuildSummary, SubjectView } from '../review.js';
import type { ReviewClient } from './client.js';
import { ReviewApp } from './review.js';
import { SubjectHistory } from './history.js';
import type { Route } from './route.js';

/**
 * The three states `ReviewApp` itself decides between, and the one that matters.
 *
 * [`review.test.tsx`](./review.test.tsx) covers every piece this component
 * arranges and could not cover the arrangement: those are static renders, and
 * the whole of this component's own logic lives in an effect. So it is mounted
 * here, in jsdom, which is the only way to reach the branch where the fetch
 * *failed* — and that branch is the reason the component is worth testing at
 * all. An empty list and a list that could not be loaded look identical, and one
 * of them is the sentence somebody merges on.
 */

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@131',
  platform: 'linux/x64',
  deviceScaleFactor: 1,
  fonts: [],
};

function build(id: string): BuildSummary {
  return {
    project: 'shop',
    build: id,
    commit: 'abcdef1234567890',
    at: '2026-08-01T10:00:00.000Z',
    identity: IDENTITY,
    retention: 'durable',
    verdicts: {
      unchanged: 4,
      changed: 1,
      new: 0,
      ignored: 0,
      unstable: 0,
      failed: 0,
    },
    decided: 0,
    pending: 1,
    coverage: { stated: true, failed: 0, excluded: 0, unreached: 0 },
  };
}

/** Everything but `builds` throws: this component is not allowed to call them. */
function clientThat(builds: () => Promise<readonly BuildSummary[]>): ReviewClient {
  const refuse = (): never => {
    throw new Error('the build list is the only call this state may make');
  };

  return {
    builds,
    build: refuse,
    catalog: refuse,
    pictureUrl: () => '',
    changelog: refuse,
    churn: refuse,
    reach: refuse,
    flakiness: refuse,
    lastChanged: refuse,
    decide: refuse,
    sweep: refuse,
    concerns: refuse,
    raise: refuse,
    moveConcern: refuse,
    imageUrl: () => '',
    imageBlob: refuse,
  };
}

/** A client that answers history and refuses everything a panel must not call. */
function historyClient(flakiness: () => Promise<Flakiness>): ReviewClient {
  const refuse = (): never => {
    throw new Error('a subject panel asks about the record and nothing else');
  };

  return {
    builds: refuse,
    build: refuse,
    catalog: refuse,
    pictureUrl: () => '',
    changelog: refuse,
    churn: refuse,
    reach: refuse,
    flakiness,
    lastChanged: refuse,
    decide: refuse,
    sweep: refuse,
    concerns: refuse,
    raise: refuse,
    moveConcern: refuse,
    imageUrl: () => '',
    imageBlob: refuse,
  };
}

function subject(): SubjectView {
  return {
    subject: 'story:card',
    verdict: 'changed',
    because: 'the rendered image differs from the baseline',
    changedPixels: 12,
    // No cause attributed, so churn and reach are not asked for — which is why
    // `historyClient` can refuse them and this still renders.
    regions: [],
    has: { before: true, after: true, diff: true },
    approvable: true,
    decision: null,
  };
}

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

async function mount(client: ReviewClient): Promise<void> {
  await act(async () => {
    root.render(<ReviewApp client={client} reviewer="marina" />);
  });
}

describe('ReviewApp', () => {
  it('reports a build list it could not load, and never as an empty one', async () => {
    // The failure this component exists to prevent. `No builds yet`, with setup
    // instructions under it, over a service that answered 503 is a green light
    // nobody gave — and worse than the bare sentence was, because it sends the
    // reader off to check a `variance push` config that is not the problem.
    await mount(
      clientThat(() => Promise.reject(new Error('GET /builds answered 503: upstream is down'))),
    );

    expect(host.textContent).toContain('upstream is down');
    expect(host.textContent).not.toContain('No builds yet');
    // And a way back: a failure with no retry is a page reload.
    expect(host.querySelector('.va-failure button')?.textContent).toBe('retry');
  });

  it('offers sign-in in the top bar, where the page keeps its way around', async () => {
    await act(async () => {
      root.render(<ReviewApp client={clientThat(() => Promise.resolve([]))} signIn="/auth/github/login" />);
    });

    const link = host.querySelector<HTMLAnchorElement>('.va-topbar a[href^="/auth/github/login"]');
    expect(link?.textContent).toBe('Sign in to decide');
    expect(link?.className).toBe('va-mode');
  });

  it('returns a reader from sign-in to the page they have reached, not the one they opened', async () => {
    const client = clientThat(() => Promise.resolve([]));
    const render = (route: Route) =>
      act(async () => {
        root.render(<ReviewApp client={client} signIn="/auth/github/login" route={route} onNavigate={() => undefined} />);
      });
    await render({ page: 'builds' });
    await render({ page: 'build', build: 'ci-7' });

    expect(host.querySelector('.va-topbar a[href^="/auth/github/login"]')?.getAttribute('href')).toBe(
      '/auth/github/login?return=%2Fbuilds%2Fci-7',
    );
  });

  it('leads from the front page to the catalog', async () => {
    const went: Route[] = [];
    await act(async () => {
      root.render(
        <ReviewApp client={clientThat(() => Promise.resolve([]))} route={{ page: 'builds' }} onNavigate={(to) => went.push(to)} />,
      );
    });
    const link = host.querySelector<HTMLAnchorElement>('.va-topbar a[href="/catalog"]');
    await act(async () => link?.click());

    expect(went).toEqual([{ page: 'catalog' }]);
  });

  it('tells the reader of a link it does not know which pages it has', async () => {
    window.history.replaceState(null, '', '/nowhere/at/all');
    try {
      await mount(clientThat(() => Promise.reject(new Error('no page asks for builds here'))));
    } finally {
      window.history.replaceState(null, '', '/');
    }

    expect(host.textContent).toContain('the catalog, the map, the notes and the changelog');
  });

  it('says the list is empty only when the service said so', async () => {
    await mount(clientThat(() => Promise.resolve([])));

    expect(host.textContent).toContain('No builds yet');
  });

  it('answers an empty store with the push configuration that fills it', async () => {
    // An empty deployment is the one absence on this surface that is a fact about
    // a setup rather than about a project, and the reader is one command from
    // finishing it. The address is the one the client is pointed at, so what they
    // copy is their own endpoint rather than a placeholder they have to edit.
    await mount({
      ...clientThat(() => Promise.resolve([])),
      endpoint: 'https://review.example.com',
    });

    const text = host.textContent ?? '';
    expect(text).toContain('"endpoint": "https://review.example.com"');
    expect(text).toContain('VARIANCE_INGEST_TOKEN');
    // A deployment that trusts the runner takes the job's own token, and no secret.
    expect(text).toContain('"github-actions"');
    expect(text).not.toContain('review token');
  });

  it('lists what came back, and asks the service once', async () => {
    let calls = 0;
    await mount(
      clientThat(() => {
        calls += 1;
        return Promise.resolve([build('run-41'), build('run-42')]);
      }),
    );

    expect(calls).toBe(1);
    expect([...host.querySelectorAll('.va-build-id')].map((node) => node.textContent)).toEqual([
      'run-41',
      'run-42',
    ]);
  });
});

describe('SubjectHistory', () => {
  const flakiness: Flakiness = {
    subject: 'story:card',
    window: {},
    runs: 20,
    sweeps: 20,
    occurrences: 6,
    absorbedRuns: 0,
    rate: 0.3,
    sweepsSince: 9,
    causes: [],
    omittedRuns: 0,
    omittedOccurrences: 0,
  };

  it('asks nothing until a reviewer asks, because a build has three hundred of these', async () => {
    let calls = 0;
    const client = historyClient(() => {
      calls += 1;
      return Promise.resolve(flakiness);
    });

    await act(async () => {
      root.render(<SubjectHistory client={client} subject={subject()} />);
    });

    expect(calls).toBe(0);
    expect(host.querySelector('.va-ask')?.textContent).toBe('Has this changed before?');

    await act(async () => {
      host.querySelector<HTMLButtonElement>('.va-ask')?.click();
    });

    expect(calls).toBe(1);
    expect(host.textContent).toContain('9 sweep(s) have not seen it since');
  });

  it('reports a record it could not read, rather than a subject with no history', async () => {
    // The same failure as the build list, one level down: "this has never been
    // unstable" is the sentence somebody approves on, and it is what an error
    // swallowed here would say.
    const client = historyClient(() =>
      Promise.reject(new Error('GET /v1/flakiness answered 500: no such table')),
    );

    await act(async () => {
      root.render(<SubjectHistory client={client} subject={subject()} />);
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.va-ask')?.click();
    });

    expect(host.textContent).toContain('no such table');
    expect(host.textContent).not.toContain('never disagreed');
  });
});
