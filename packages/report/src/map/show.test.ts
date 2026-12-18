// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mapPane } from './pane.js';
import { drawAddress } from './show.js';
import type { DrawnMap } from './code-map.js';

const HOSTILE = '<script>globalThis.ran = true</script><img src=x onerror="globalThis.ran = true">';
const map: DrawnMap = {
  current: true,
  areas: [{ id: '1', name: HOSTILE, packages: 2, low: 1, high: 2, median: 1 }],
  roles: [HOSTILE],
  packages: [
    { package: HOSTILE, directory: HOSTILE, layer: 2, takes: ['core'], area: '1', folders: [{ folder: HOSTILE, layer: 1, takes: [], counts: [1], unlisted: 1 }, { folder: 'src', layer: 1, takes: [], counts: [1], unlisted: 0 }] },
    { package: 'core', directory: 'core', layer: 1, takes: [], area: '1' },
  ],
};

// jsdom lays nothing out, so there is no size to observe.
beforeAll(() => void vi.stubGlobal('ResizeObserver', class { observe() {} }));
afterAll(() => void vi.unstubAllGlobals());

function shown(hash: string, unrecorded?: string, view = map): HTMLElement {
  const { tab, detail } = mapPane(view, unrecorded === undefined ? {} : { unrecorded });
  const main = document.createElement('main');
  document.body.replaceChildren(main);
  drawAddress({ tabs: [tab], detail }, hash, main);
  return main;
}

describe('a map drawn at an address', () => {
  const name = encodeURIComponent(HOSTILE);
  it.each(['', '#area/1', `#package/${name}`, `#folder/${encodeURIComponent(`${HOSTILE}#${HOSTILE}`)}`])('draws a name that is markup as text at "%s"', (hash) => {
    const main = shown(hash);
    expect(main.querySelector('svg.map')).not.toBeNull();
    expect(main.textContent).toContain(HOSTILE);
    expect(main.querySelector('script, img')).toBeNull();
    expect(globalThis).not.toHaveProperty('ran');
  });

  it('links the starting packages in dependency layer order', () => {
    const view: DrawnMap = {
      ...map,
      scope: { from: 'src/', seeds: 2, startPackages: ['core', HOSTILE], files: 2, unresolved: 0, unowned: 0 },
    };
    const { tab } = mapPane(view);
    const table = tab.tables().find((held) => held.id === 'starting-packages')!;
    const [names, layers] = table.columns;
    expect(table.count).toBe(2);
    expect([names!.at(0), layers!.at(0), names!.link!(0)]).toEqual([HOSTILE, 2, `package/${encodeURIComponent(HOSTILE)}`]);
    expect([names!.at(1), layers!.at(1)]).toEqual(['core', 1]);
  });

  it('says an area address has no results when its packages lie outside the scope', () => {
    const view: DrawnMap = {
      ...map,
      areas: [...map.areas, { id: '2', name: 'Outside', packages: 1, low: 1, high: 1, median: 1 }],
      scope: { from: 'core/', seeds: 1, startPackages: ['core'], files: 1, unresolved: 0, unowned: 0 },
      packages: map.packages.filter((one) => one.package === 'core'),
    };
    expect(shown('#area/2', undefined, view).textContent).toBe('The page holds nothing at area/2.');
  });

  it('says it holds nothing at an address that is not percent-encoding', () => {
    expect(shown('#package/%').textContent).toBe('The page holds nothing at package/%.');
  });

  it('says why nothing recorded is drawn, where the page knows', () => {
    const main = shown('', 'the recording stays with CI');
    expect(main.querySelector('dl')!.textContent).toBe('teststhe recording stays with CI');
    expect([...main.querySelectorAll<HTMLButtonElement>('button:disabled')].map((each) => [each.textContent, each.title])).toEqual([
      ['what tests entered', 'the recording stays with CI'],
      ['what own tests entered', 'the recording stays with CI'],
      ['grade of functions', 'the recording stays with CI'],
    ]);
  });
});
