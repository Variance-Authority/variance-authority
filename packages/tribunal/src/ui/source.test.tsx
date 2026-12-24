// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { build, clientThat, subject } from '../__fixtures__/build-page.js';
import type { BuildSource } from '../review-ingest-types.js';
import { BuildList } from './builds.js';
import { BuildPage } from './docket.js';

/** What the list and the page of a build call it, and where its commit, pull request and CI run lead. */

const REPOSITORY = 'https://github.example/shop/front';
const RUN = `${REPOSITORY}/actions/runs/9`;
const COMMIT = `${REPOSITORY}/commit/commit60000000`;
const PULL = { number: 95, address: `${REPOSITORY}/pull/95` };

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const from = (source?: BuildSource) => ({ ...build('6', [subject()]), ...(source === undefined ? {} : { source }) });

async function page(source?: BuildSource): Promise<{ readonly named: string; readonly links: Record<string, string> }> {
  await act(async () => {
    root.render(
      <BuildPage
        client={clientThat(from(source), build('5', []))}
        reviewer="marina"
        route={{ page: 'build', build: '6' }}
        go={() => undefined}
      />,
    );
  });
  const links = [...host.querySelectorAll<HTMLAnchorElement>('.va-topbar-meta a:not(.va-mode)')];
  return {
    named: host.querySelector('.va-topbar-title')?.textContent ?? '',
    links: Object.fromEntries(links.map((link) => [link.textContent, link.getAttribute('href') ?? ''])),
  };
}

async function listed(source?: BuildSource): Promise<string | null | undefined> {
  await act(async () => root.render(<BuildList builds={[from(source)]} go={() => undefined} />));
  return host.querySelector('.va-build-id')?.textContent;
}

describe('a build that says where it came from', () => {
  it('is named by its commit, in the list and on its page, and keeps its id beside the name', async () => {
    expect(await listed({ title: 'Round the corners' })).toBe('Round the corners');
    expect((await page({ title: 'Round the corners' })).named).toBe('Round the cornerssnkr-shop · build 6');
  });

  it('leads to its commit, its pull request and its CI run', async () => {
    expect((await page({ title: 'Round the corners', commit: COMMIT, pull: PULL, run: RUN })).links).toEqual({
      commit60: COMMIT,
      '#95': PULL.address,
      'CI run': RUN,
    });
    const opened = [...host.querySelectorAll('.va-topbar-meta a:not(.va-mode)')];
    expect(opened.map((link) => link.getAttribute('rel'))).toEqual(['noreferrer', 'noreferrer', 'noreferrer']);
  });

  it('keeps its id as its name when a pull request ran it', async () => {
    const source = { commit: COMMIT, pull: PULL, run: RUN };

    expect(await listed(source)).toBe('6');
    const { named, links } = await page(source);
    expect(named).toBe('Build 6snkr-shop');
    expect(links['#95']).toBe(PULL.address);
  });

  it('is named by its id, with nothing to follow, when the push did not say', async () => {
    expect(await listed()).toBe('6');
    expect(await page()).toEqual({ named: 'Build 6snkr-shop', links: {} });
  });

  it('makes no link of an address that is not a web page', async () => {
    const source = { commit: 'javascript:alert(1)', pull: { number: 95, address: 'data:text/html,95' }, run: 'file:///etc/passwd' };
    expect((await page(source)).links).toEqual({});
    expect(host.querySelector('.va-topbar-meta')?.textContent).toContain('#95');
  });
});
