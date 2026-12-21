// @vitest-environment jsdom
// compass: variance-authority.reach.crossings
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evidencePane } from './view-evidence.js';
import { panesOf } from './view-panes.js';
import type { ViewRecord } from './view-record.js';
import { evidenceChildren, type EvidenceRows } from './view-evidence-data.js';

const ROWS: EvidenceRows = {
  coverage: [
    { path: 'packages/core/a.ts', weight: 60, entered: 30 },
    { path: 'packages/core/b.ts', weight: 20, entered: 20 },
    { path: 'packages/kit/c.ts', weight: 20, entered: 0 },
    { path: 'packages/kit/unread.ts', weight: undefined },
  ],
  cost: [
    { path: 'packages/core/a.test.ts', weight: 30 },
    { path: 'packages/core/zero.test.ts', weight: 0 },
  ],
};
let resized: (() => void)[] = [];

beforeEach(() => {
  resized = [];
  vi.stubGlobal('ResizeObserver', class { constructor(draw: () => void) { resized.push(draw); } observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
});
afterEach(() => {
  document.body.replaceChildren();
  location.hash = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function shown(root: HTMLElement): HTMLElement {
  document.body.replaceChildren(root);
  for (const draw of resized) draw();
  return root;
}
const tiles = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('.evidence-tile')];
const labels = (root: HTMLElement) => tiles(root).map((tile) => tile.getAttribute('aria-label'));

describe('Run evidence', () => {
  it('draws what is inside each folder, so one folder holding every file still shows its parts', () => {
    const root = shown(evidencePane(() => ROWS).showFolder('', 'coverage'));
    expect(labels(root)).toEqual([
      'packages/ · 100 regions · 50% entered (50 of 100)',
      'packages/core/ · 80 regions · 62.5% entered (50 of 80)',
      'packages/kit/ · 20 regions · 0% entered (0 of 20)',
    ]);
    const [outer, core] = tiles(root).map(({ style }) => ({ top: Number.parseFloat(style.top), width: Number.parseFloat(style.width) }));
    expect(core!.top).toBeGreaterThan(outer!.top);
    expect(core!.width).toBeLessThan(outer!.width);
  });

  it('paints a folder no test entered apart from one that few entered', () => {
    const root = shown(evidencePane(() => ({ cost: [], coverage: [
      { path: 'few/a.ts', weight: 10000, entered: 1 },
      { path: 'none/a.ts', weight: 10000, entered: 0 },
    ] })).showFolder('', 'coverage'));
    const fills = Object.fromEntries(tiles(root).map((tile) => [tile.title.split(' ')[0], tile.style.getPropertyValue('--fill')]));
    expect(fills['none/']).not.toBe(fills['few/']);
    expect([...root.querySelectorAll('.evidence-legend li')].map((item) => item.textContent)).toContain('none entered');
  });

  it('opens a folder from the outer or the inner tile, and a file at its record', () => {
    const pane = evidencePane(() => ROWS);
    const root = shown(pane.showFolder('', 'coverage'));
    tiles(root)[0]!.click();
    expect(location.hash).toBe('#evidence-folder/coverage%2Fpackages');
    tiles(root)[1]!.click();
    expect(location.hash).toBe('#evidence-folder/coverage%2Fpackages%2Fcore');
    shown(pane.showFolder('packages/core', 'coverage'));
    expect(tiles(root).map((tile) => tile.getAttribute('href'))).toEqual(['#module/packages%2Fcore%2Fa.ts', '#module/packages%2Fcore%2Fb.ts']);
  });

  it('climbs to any folder on its path', () => {
    const root = shown(evidencePane(() => ROWS).showFolder('packages/core', 'coverage'));
    const path = [...root.querySelectorAll<HTMLElement>('.evidence-path button')];
    expect(path.map((step) => step.textContent)).toEqual(['Repository', 'packages', 'core']);
    path[1]!.click();
    expect(location.hash).toBe('#evidence-folder/coverage%2Fpackages');
    path[0]!.click();
    expect(location.hash).toBe('#evidence-folder/coverage%2F');
  });

  it('opens from its tab where it was left, and from the address of a folder', () => {
    // The encoder of a record loads Node's own files, which jsdom refuses; the panes read no more of it here.
    const record = { bytes: new Uint8Array(), parts: { parts: [], ofCase: () => [] } } as unknown as ViewRecord;
    const panes = panesOf(record, 'unit', { evidence: evidencePane(() => ROWS) });
    expect(labels(shown(panes.detail('evidence-folder', 'cost/packages/core')!.element!()))).toEqual(['packages/core/a.test.ts · 30 ms']);
    location.hash = '';
    const tab = panes.tabs.find(({ id }) => id === 'evidence')!;
    expect(labels(shown(tab.element!()))).toEqual(['packages/core/a.test.ts · 30 ms']);
    expect(location.hash).toBe('#evidence-folder/cost%2Fpackages%2Fcore');
    expect([tab.facts(), tab.tables()]).toEqual([[], []]);
    expect(panes.detail('evidence-folder', 'time/packages')).toBeUndefined();
    const overview = panes.tabs.find(({ id }) => id === 'overview')!;
    expect(overview.element!().textContent).toContain('Recorded suite');
    expect([overview.facts(), overview.tables()]).toEqual([[], []]);
  });

  it('leaves out the parts of a tile too small to show them', () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(20);
    expect(labels(shown(evidencePane(() => ROWS).showFolder('', 'coverage')))).toEqual(['packages/ · 100 regions · 50% entered (50 of 100)']);
  });

  it('steps out to a folder that has the other reading, and says so', () => {
    const pane = evidencePane(() => ROWS);
    const root = shown(pane.showFolder('packages/kit', 'coverage'));
    const picker = root.querySelector('select')!;
    picker.value = 'cost';
    picker.dispatchEvent(new Event('change'));
    expect(root.querySelector('.evidence-note')!.textContent).toContain('This reading has no files in packages/kit. Showing packages.');
    expect(root.querySelector<HTMLElement>('.evidence-legend')!.hidden).toBe(true);
    expect(location.hash).toBe('#evidence-folder/cost%2Fpackages');
  });

  it('says there is nothing to draw where every reading is zero or absent', () => {
    const root = shown(evidencePane(() => ({ coverage: [], cost: [{ path: 'a.test.ts', weight: 0 }] })).showFolder('', 'cost'));
    expect(root.querySelector('.evidence-canvas')!.textContent).toContain('No positive values to draw here.');
  });
});

describe('the figures of a folder', () => {
  it('keeps an absent reading apart from zero and orders by weight, absent last', () => {
    expect(evidenceChildren([{ path: 'b.ts', weight: undefined }, { path: 'a.ts', weight: 0, entered: 0 }, { path: 'src/c.ts', weight: 3, entered: 1 }], '')
      .map(({ name, folder, weight, share }) => ({ name, folder, weight, share }))).toEqual([
      { name: 'src', folder: true, weight: 3, share: 33.3 },
      { name: 'a.ts', folder: false, weight: 0, share: undefined },
      { name: 'b.ts', folder: false, weight: undefined, share: undefined },
    ]);
  });
});
