// @vitest-environment jsdom
// compass: variance-authority.reach.crossings
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evidencePane } from './view-evidence.js';
import { enteredPercent, evidenceChildren, type EvidenceRows } from './view-evidence-data.js';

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
    const root = shown(evidencePane(() => ROWS).showMeasure('coverage'));
    expect(labels(root)).toEqual([
      'packages/ · 100 regions · 50% entered (50 of 100)',
      'packages/core/ · 80 regions · 62.5% entered (50 of 80)',
      'packages/kit/ · 20 regions · 0% entered (0 of 20)',
    ]);
    const [outer, core] = tiles(root).map(({ style }) => ({ top: Number.parseFloat(style.top), width: Number.parseFloat(style.width) }));
    expect(core!.top).toBeGreaterThan(outer!.top);
    expect(core!.width).toBeLessThan(outer!.width);
  });

  it('opens a folder from the outer or the inner tile, and a file at its record', () => {
    const pane = evidencePane(() => ROWS);
    const root = shown(pane.showMeasure('coverage'));
    tiles(root)[0]!.click();
    expect(location.hash).toBe('#evidence-folder/coverage%2Fpackages');
    tiles(root)[1]!.click();
    expect(location.hash).toBe('#evidence-folder/coverage%2Fpackages%2Fcore');
    shown(pane.showFolder('packages/core', 'coverage'));
    expect(tiles(root).map((tile) => tile.getAttribute('href'))).toEqual(['#module/packages%2Fcore%2Fa.ts', '#module/packages%2Fcore%2Fb.ts']);
  });

  it('leaves out the parts of a tile too small to show them', () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(20);
    expect(labels(shown(evidencePane(() => ROWS).showMeasure('coverage')))).toEqual(['packages/ · 100 regions · 50% entered (50 of 100)']);
  });

  it('names the tile under the pointer', () => {
    const root = shown(evidencePane(() => ROWS).showMeasure('coverage'));
    const caption = root.querySelector('.evidence-caption')!;
    tiles(root)[2]!.dispatchEvent(new Event('pointerenter'));
    expect(caption.textContent).toBe('packages/kit/ · 20 regions · 0% entered (0 of 20)');
    tiles(root)[2]!.dispatchEvent(new Event('pointerleave'));
    expect(caption.textContent).toBe('');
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
    const root = shown(evidencePane(() => ({ coverage: [], cost: [{ path: 'a.test.ts', weight: 0 }] })).showMeasure('cost'));
    expect(root.querySelector('.evidence-canvas')!.textContent).toContain('No positive values to draw here.');
  });
});

describe('the figures of a folder', () => {
  it('keeps an absent reading apart from zero and orders by weight, absent last', () => {
    expect(evidenceChildren([{ path: 'b.ts', weight: undefined }, { path: 'a.ts', weight: 0, entered: 0 }, { path: 'src/c.ts', weight: 3, entered: 1 }], '')
      .map(({ name, folder, weight, share }) => ({ name, folder, weight, share }))).toEqual([
      { name: 'src', folder: true, weight: 3, share: 1 / 3 },
      { name: 'a.ts', folder: false, weight: 0, share: undefined },
      { name: 'b.ts', folder: false, weight: undefined, share: undefined },
    ]);
  });

  it('never rounds a share up to a whole', () => {
    expect([enteredPercent(0.9999), enteredPercent(1), enteredPercent(2 / 3)]).toEqual([99.9, 100, 66.6]);
  });
});
