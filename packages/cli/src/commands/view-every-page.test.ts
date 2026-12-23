// @vitest-environment jsdom
// compass: variance-authority.reach.crossings
import type { Table } from '@variance-authority/report/map';
import { describe, expect, it } from 'vitest';
import { everyModules, everyRows, type EveryRead } from './view-every.js';
import { panesOf } from './view-panes.js';

/** What the page over every recorded suite draws from its combined figures: the Overview, and what a file's address opens. */

const EVERY: EveryRead = {
  regions: 1000,
  run: 250,
  unjoined: 0,
  suites: [
    { name: 'unit', kind: 'unit', run: 200, cases: 1200, testFiles: 2, commit: '0123456789abcdef' },
    { name: 'browser', kind: 'e2e', run: 100, cases: 1, testFiles: 1 },
  ],
  left: [],
  modules: [
    { path: 'src/a.ts', regions: 10, run: 4, by: ['unit', 'browser'] },
    { path: 'src/alone.ts', regions: 3, run: 0, by: [] },
    { path: 'src/types.ts', regions: 0, run: 0, by: [] },
  ],
  tests: [{ path: 'src/a.test.ts', weight: 44, before: 4, by: ['unit'] }],
};

const panes = (every: EveryRead = EVERY) => panesOf(undefined, '', { every });
const suitesCard = (every: EveryRead) => panes(every).tabs[0]!.element!().querySelector('.overview-scope')!;
const lines = (every: EveryRead) => [...suitesCard(every).querySelectorAll('li')].map((line) => [line.querySelector('span')!.textContent, line.querySelector('strong')!.textContent]);
const cells = (table: Table) => Array.from({ length: table.count }, (_, row) => table.columns.map(({ at }) => at(row)));

describe('the Overview over every recorded suite', () => {
  it('says each suite\'s share of the regions of every suite, its kind where that differs from its name, and its commit where known', () => {
    expect(lines(EVERY)).toEqual([
      ['unit: 1,200 cases in 2 test files, recorded at 012345678', '20%'],
      ['browser: e2e, 1 case in 1 test file', '10%'],
    ]);
  });

  it('claims no share where the suites hold no region', () => {
    expect(lines({ ...EVERY, regions: 0, run: 0 }).map(([, share]) => share)).toEqual(['Unavailable', 'Unavailable']);
  });

  it('says what the figures leave out, and nothing where they leave out nothing', () => {
    expect(suitesCard(EVERY).textContent).not.toMatch(/Not counted|source index|joined/u);
    const said = suitesCard({ ...EVERY, left: ['site: nothing is recorded'], sourceMissed: 'it was not built', unjoined: 1 }).textContent;
    expect(said).toContain('Not counted: site: nothing is recorded.');
    expect(said).toContain('the source index was not read: it was not built');
    expect(said).toContain('1 region could not be joined across suites.');
    expect(suitesCard({ ...EVERY, unjoined: 2 }).textContent).toContain('2 regions could not be joined across suites.');
  });
});

describe('a file\'s address over every recorded suite', () => {
  it('opens a source file on its combined counts, and the command for each suite that entered it', () => {
    const detail = panes().detail('module', 'src/a.ts')!;
    expect(detail.facts).toEqual([['regions', 10], ['regions entered', 4], ['regions no test entered', 6], ['entered by', 'unit, browser']]);
    expect([...detail.element!().querySelectorAll('code')].map((code) => code.textContent)).toEqual(['variance view --suite unit', 'variance view --suite browser']);
  });

  it('offers no command for a source file no suite entered', () => {
    const detail = panes().detail('module', 'src/alone.ts')!;
    expect(detail.facts).toContainEqual(['entered by', 'no suite']);
    expect(detail.element).toBeUndefined();
  });

  it('opens a test file on its cost and the suites that ran it', () => {
    const detail = panes().detail('test', 'src/a.test.ts')!;
    expect(detail.facts).toEqual([['cost', 44, 'ms'], ['before its cases', 4, 'ms'], ['run by', 'unit']]);
    expect(detail.element!().textContent).toBe('For its cases and the regions they entered, open one suite: variance view --suite unit.');
  });

  it('opens nothing for a file no suite holds, or for a kind the page does not carry', () => {
    expect(['module', 'test', 'tier', 'evidence-folder', 'region'].map((kind) => panes().detail(kind, 'src/none.ts'))).toEqual(Array(5).fill(undefined));
  });
});

describe('the rows over every recorded suite', () => {
  it('gives a source file with no region no weight, so it is never drawn as unentered', () => {
    expect(everyRows(EVERY).coverage).toEqual([
      { path: 'src/a.ts', weight: 10, entered: 4 },
      { path: 'src/alone.ts', weight: 3, entered: 0 },
      { path: 'src/types.ts', weight: undefined },
    ]);
  });

  it('gives the Map each source file\'s regions, those no test entered, and the suites that entered it', () => {
    expect(cells(everyModules(EVERY))).toEqual([['src/a.ts', 10, 6, 'unit, browser'], ['src/alone.ts', 3, 3, ''], ['src/types.ts', 0, 0, '']]);
  });
});
