// @vitest-environment jsdom
// compass: variance-authority.reach.crossings
import { describe, expect, it } from 'vitest';
import type { EvidenceRows } from './view-evidence-data.js';
import { runOverview } from './view-overview.js';

const ROWS: EvidenceRows = {
  coverage: [
    { path: 'src/a.ts', weight: 4, entered: 1 },
    { path: 'src/b.ts', weight: 6, entered: 6 },
  ],
  cost: [
    { path: 'src/a.test.ts', weight: 1500, before: 300 },
    { path: 'src/b.test.ts', weight: 20 },
  ],
};
const UNIT = { suite: 'unit', commit: 'abc123', testFiles: 2, cases: 7, suites: [] };

/** Each card, by its heading. */
function cards(root: HTMLElement): Record<string, HTMLElement> {
  return Object.fromEntries([...root.querySelectorAll('section')].map((card) => [card.querySelector('h2')!.textContent!, card]));
}
const links = (card: HTMLElement) => [...card.querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href')]);

describe('the Overview', () => {
  it('says why each suite with no usable record is left out of one suite\'s page', () => {
    const { 'Recorded suite': card } = cards(runOverview(ROWS, { ...UNIT, left: ['e2e: nothing is recorded'] }));
    expect(card!.textContent).toContain('Not counted: e2e: nothing is recorded.');
  });

  it('names the recorded suite its figures come from, and the other suites with cases they leave out', () => {
    const { 'Recorded suite': card } = cards(runOverview(ROWS, { ...UNIT, suites: [{ name: 'unit', cases: 7 }, { name: 'integration', cases: 1468 }, { name: 'site', cases: 0 }, { name: 'chromium', cases: 1 }] }));
    expect(card!.textContent).toContain('unit');
    expect(card!.textContent).toContain('2 test files, 7 cases, recorded at commit abc123');
    expect(card!.textContent).toContain('leave out integration (1,468 cases) and chromium (1 case)');
    expect(card!.textContent).toContain('variance view --suite integration');
    expect(links(card!)).toEqual([['Run metadata', '#run-metadata']]);
  });

  it('claims no left-out suite, commit or cases the page does not know of', () => {
    const { 'Recorded suite': card } = cards(runOverview(ROWS, { suite: 'unit', testFiles: 1, suites: [] }));
    expect(card!.textContent).toContain('1 test file.');
    expect(card!.textContent).not.toMatch(/leave out|--suite|commit|case/u);
  });

  it('reads coverage and the share before cases from the files that hold each reading', () => {
    const { 'Recorded regions entered': coverage, 'Share of file time before cases': timing } = cards(runOverview(ROWS, UNIT));
    expect(coverage!.textContent).toContain('70%');
    expect(coverage!.textContent).toContain('7 of 10 recorded regions entered. 3 unentered.');
    expect(timing!.textContent).toContain('20%');
    expect(timing!.textContent).toContain('300 ms before cases out of 1.50 s');
    expect([...links(coverage!), ...links(timing!)]).toEqual([['Explore coverage', '#evidence-folder/coverage%2F'], ['Explore test cost', '#evidence-folder/cost%2F']]);
  });

  it('ranks the costliest test files and the source files with the most unentered regions, each opening its record', () => {
    const { 'Highest-cost test files': slow, 'Source files with the most unentered regions': gaps } = cards(runOverview(ROWS, UNIT));
    expect(links(slow!)).toEqual([['src/a.test.ts', '#test/src%2Fa.test.ts'], ['src/b.test.ts', '#test/src%2Fb.test.ts']]);
    expect(links(gaps!)).toEqual([['src/a.ts', '#module/src%2Fa.ts']]);
  });

  it('says a reading is unavailable, and links to no view of it, when the record has none', () => {
    const held = cards(runOverview(undefined, UNIT));
    expect(Object.keys(held)).toEqual(['Recorded regions entered', 'Share of file time before cases', 'Recorded suite']);
    expect(held['Recorded regions entered']!.textContent).toContain('UnavailableThe record has no regions to count.');
    expect(held['Share of file time before cases']!.textContent).toContain('UnavailableThe record has no measured phases before cases.');
    expect(links(held['Recorded regions entered']!)).toEqual([]);
  });

  it('reads a file without a recorded cost as unavailable, never as zero', () => {
    const held = cards(runOverview({ coverage: [], cost: [{ path: 'src/a.test.ts', weight: undefined }] }, UNIT));
    expect(Object.keys(held)).toEqual(['Recorded regions entered', 'Share of file time before cases', 'Recorded suite']);
    expect(held['Share of file time before cases']!.textContent).toContain('Unavailable');
  });
});
