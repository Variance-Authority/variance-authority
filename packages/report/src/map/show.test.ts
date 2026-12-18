// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mapPane } from './pane.js';
import { drawAddress } from './show.js';
import { MOST, type DrawnMap } from './code-map.js';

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

  it('names a type-only crossing on both package pages', () => {
    const [consumer, dependency] = map.packages;
    const view = { ...map, packages: [{ ...consumer!, typeOnlyTakes: ['core'] }, dependency!] };
    const { detail } = mapPane(view);
    for (const [pack, label] of [[HOSTILE, 'Takes'], ['core', 'Taken by']] as const) {
      const table = detail('package', pack)?.tables.find((one) => one.label === label);
      expect(table?.columns.find((column) => column.name === 'import')?.at(0)).toBe('Type only');
      const main = shown(`#package/${encodeURIComponent(pack)}`, undefined, view);
      expect(main.querySelector('svg.map path.takes.lit.type-only')).not.toBeNull();
    }
  });

  it('draws a grouped connector as type only when all its package pairs are type only', () => {
    const packages = [
      { package: 'a', directory: 'a', layer: 2, takes: ['b', 'c'], typeOnlyTakes: ['b'], area: '1' },
      { package: 'b', directory: 'b', layer: 1, takes: [], area: '2' },
      { package: 'c', directory: 'c', layer: 1, takes: [], area: '2' },
      { package: 'x', directory: 'x', layer: 2, takes: ['z'], typeOnlyTakes: ['z'], area: '1' },
      { package: 'z', directory: 'z', layer: 1, takes: [], area: '3' },
      ...Array.from({ length: MOST }, (_, at) => ({ package: `p${at}`, directory: `p${at}`, layer: 1, takes: [], area: '3' })),
    ];
    const areas = ['1', '2', '3'].map((id) => ({ id, name: id, packages: MOST, low: 1, high: 31, median: 30 }));
    const scope = { from: 'a/', seeds: 1, startPackages: ['a'], files: packages.length, unresolved: 0, unowned: 0 };
    const main = shown('#map', undefined, { ...map, packages, areas, scope });
    const [dashed] = main.querySelectorAll('svg.map path.takes.type-only');
    const [mixed] = main.querySelectorAll('svg.map path.takes:not(.type-only)');
    expect(dashed?.classList.contains('w2')).toBe(true);
    expect(mixed?.classList.contains('w3')).toBe(true);
    expect(main.querySelector('.legend .type-only')?.parentElement?.textContent).toBe('Type only1');
    const { detail } = mapPane({ ...map, packages, areas, scope });
    const importAt = (area: string, label: string) => detail('area', area)?.tables
      .find((one) => one.label === label)?.columns.find((column) => column.name === 'import');
    expect([importAt('1', 'Takes')?.at(0), importAt('1', 'Takes')?.at(1)]).toEqual([undefined, 'Type only']);
    expect(importAt('3', 'Taken by')?.at(0)).toBe('Type only');
  });

  it('keeps a type-only crossing visible beside its reciprocal value crossing', () => {
    const [consumer, dependency] = map.packages;
    const view = { ...map, packages: [
      { ...consumer!, layer: 2, takes: ['core'], typeOnlyTakes: ['core'] },
      { ...dependency!, layer: 2, takes: [HOSTILE] },
    ] };
    const main = shown('#map', undefined, view);
    const points = (selector: string) => main.querySelector(selector)?.getAttribute('d')?.match(/-?\d+(?:\.\d+)?/gu);
    const dashed = points('svg.map path.takes.type-only');
    const solid = points('svg.map path.takes:not(.type-only)');
    expect(dashed).toHaveLength(8);
    expect(solid).toHaveLength(8);
    // Opposite directions on the same curve reverse the control points as well.
    expect(dashed?.slice(2, 6)).not.toEqual([
      ...solid!.slice(4, 6), ...solid!.slice(2, 4),
    ]);
  });

  it('draws direct package relationships across areas and groups a crowded neighbourhood', () => {
    const filler = Array.from({ length: MOST }, (_, at) => ({
      package: `p${at}`, directory: `p${at}`, layer: 1, takes: [], area: '3',
    }));
    const tool = { package: 'tool', directory: 'tool', layer: 3, takes: ['api'], typeOnlyTakes: ['api'], area: '2' };
    const packages = [
      tool,
      { package: 'api', directory: 'api', layer: 2, takes: ['base'], area: '1' },
      { package: 'base', directory: 'base', layer: 1, takes: [], area: '1' },
      { package: 'consumer', directory: 'consumer', layer: 4, takes: ['tool'], area: '3' },
      ...filler,
    ];
    const areas = [
      { id: '1', name: 'API', packages: 2, low: 1, high: 2, median: 1 },
      { id: '2', name: 'Tools', packages: 1, low: 3, high: 3, median: 3 },
      { id: '3', name: 'Consumers', packages: MOST + 1, low: 1, high: 4, median: 1 },
    ];
    const view = { ...map, packages, areas };
    const graph = shown('#package/tool', undefined, view).querySelector('svg.map')!;
    const links = [...graph.querySelectorAll('a.package')].map((node) => node.getAttribute('href')).sort();
    expect(links).toEqual(['#area/2', '#package/api', '#package/consumer']);
    expect([...graph.querySelectorAll('text.layer')].map((node) => node.textContent)).toEqual(['layer 4', 'layer 3', 'layer 2']);
    expect(graph.querySelector('path.takes.lit.type-only')).not.toBeNull();
    expect(graph.querySelector('path.takes.lit:not(.type-only)')).not.toBeNull();

    const crowded = shown('#package/area%2F3', undefined, {
      ...view,
      packages: [
        { ...tool, package: 'area/3', takes: [...tool.takes, ...filler.map((one) => one.package)] },
        ...packages.slice(1).map((one) => one.package === 'consumer' ? { ...one, takes: ['area/3'] } : one),
      ],
    }).querySelector('svg.map')!;
    expect(crowded.querySelector('a.package[aria-current="true"]')?.getAttribute('data-key')).toBe('area/3');
    expect(crowded.querySelector('a.package[data-key="api"]')?.getAttribute('href')).toBe('#package/api');
    expect([...crowded.querySelectorAll('text.layer')].map((node) => node.textContent)).toContain('layer 2');
    expect(crowded.querySelector('a.area[href="#area/3"] text.note')?.textContent).toBe(`${MOST + 1} packages, layers 1–4`);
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
