// compass: variance-authority.reach.crossings
/** The page over every recorded suite: its overview, and what one file of it says. */

import { address, html, percentOf, type Detail, type Table } from '@variance-authority/report/map';
import { many } from './prose-counts.js';
import type { EvidenceFile, EvidenceRows } from './view-evidence-data.js';
import { finding, leftOut, overviewOf } from './view-overview.js';

const NUMBER = new Intl.NumberFormat('en-US');

/** One recorded suite's own part of the combined figures. */
export interface EverySuite {
  /** Empty where the config declares no suite. */
  readonly name: string;
  readonly kind?: string;
  /** The regions its cases ran, out of the regions of every suite. */
  readonly run: number;
  readonly cases: number;
  readonly testFiles: number;
  readonly commit?: string;
}

/** What the recorded suites ran together; a region counts once however many of them ran it. */
export interface EveryRead {
  readonly regions: number;
  readonly run: number;
  /** The regions of one suite that no region of another could be matched to. */
  readonly unjoined: number;
  readonly suites: readonly EverySuite[];
  /** Each declared suite the figures leave out, and why. */
  readonly left: readonly string[];
  /** Why the figures are over every recorded file and not what the declared entry points reach, where the source index was not read. */
  readonly sourceMissed?: string;
  readonly modules: readonly { readonly path: string; readonly regions: number; readonly run: number; readonly by: readonly string[] }[];
  readonly tests: readonly (Pick<EvidenceFile, 'path' | 'weight' | 'before'> & { readonly by: readonly string[] })[];
}

/** The rows Run evidence and Overview draw. */
export const everyRows = ({ modules, tests }: EveryRead): EvidenceRows => ({
  coverage: modules.map(({ path, regions, run }) => (regions === 0 ? { path, weight: undefined } : { path, weight: regions, entered: run })),
  cost: tests,
});

/** The source files under the column names the Map reads. */
export const everyModules = ({ modules }: EveryRead): Table => ({
  id: 'modules',
  label: 'Source files',
  hint: 'each source file any recorded suite holds',
  count: modules.length,
  columns: [
    { name: 'module', at: (row) => modules[row]!.path, link: (row) => address('module', modules[row]!.path) },
    { name: 'regions', at: (row) => modules[row]!.regions },
    { name: 'regions no test entered', at: (row) => modules[row]!.regions - modules[row]!.run },
    { name: 'entered by', at: (row) => modules[row]!.by.join(', ') },
  ],
});

/** The figures of every suite, closed by what each of them adds. */
export function everyOverview(every: EveryRead): HTMLElement {
  const { suites, regions, left, unjoined, sourceMissed } = every;
  const card = finding('Recorded suites', NUMBER.format(suites.length), 'A region counts once, however many suites entered it. Each share is out of the regions of every suite.');
  card.classList.add('overview-scope');
  const list = html('ol', 'overview-ranking');
  for (const { name, kind, run, cases, testFiles, commit } of suites) {
    const line = html('li', '');
    const said = [
      ...(kind === undefined || kind === name ? [] : [kind]),
      `${many(cases, 'case', NUMBER.format)} in ${many(testFiles, 'test file', NUMBER.format)}`,
      ...(commit === undefined ? [] : [`recorded at ${commit.slice(0, 9)}`]),
    ].join(', ');
    line.append(html('span', '', `${name}: ${said}`), html('strong', '', regions === 0 ? 'Unavailable' : `${percentOf(run, regions)}%`));
    list.append(line);
  }
  card.append(list);
  if (left.length > 0) card.append(leftOut(left));
  if (sourceMissed !== undefined) card.append(html('p', '', `Counted over every recorded file, because the source index was not read: ${sourceMissed}`));
  if (unjoined > 0) card.append(html('p', '', `${NUMBER.format(unjoined)} ${unjoined === 1 ? 'region' : 'regions'} could not be joined across suites.`));
  return overviewOf(everyRows(every), card);
}

/** What `module/<path>` and `test/<path>` open: the combined figures, and the command that opens the file in one suite's own record. */
export function everyDetail(every: EveryRead, kind: 'module' | 'test', path: string): Detail | undefined {
  if (kind === 'module') {
    const module = every.modules.find((one) => one.path === path);
    return module === undefined ? undefined : opens(module, kind, [
      ['regions', module.regions], ['regions entered', module.run], ['regions no test entered', module.regions - module.run],
      ['entered by', module.by.length === 0 ? 'no suite' : module.by.join(', ')],
    ]);
  }
  const test = every.tests.find((one) => one.path === path);
  return test === undefined ? undefined : opens(test, kind, [['cost', test.weight, 'ms'], ['before its cases', test.before, 'ms'], ['run by', test.by.join(', ')]]);
}

function opens({ path, by }: { readonly path: string; readonly by: readonly string[] }, kind: 'module' | 'test', facts: Detail['facts']): Detail {
  return {
    title: path, facts, tables: [],
    ...(by.length === 0 ? {} : { element: () => {
      const line = html('p', '', kind === 'module' ? 'For its regions and the tests that entered them, open one suite: ' : 'For its cases and the regions they entered, open one suite: ');
      line.append(...by.flatMap((suite, at) => [...(at === 0 ? [] : [', ']), html('code', '', `variance view --suite ${suite}`)]), '.');
      return line;
    } }),
  };
}
