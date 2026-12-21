// compass: variance-authority.reach.crossings
/**
 * The tabs of the page and what each address shows. An address is `kind/key`,
 * the key percent-encoded; one no tab or row answers says so.
 */

import { mapPane, type Beside, type Detail, type Panes, type PlacedModules, type Tab, type Table, type ViewMap } from '@variance-authority/report/map';
import { evidencePane } from './view-evidence.js';
import { runOverview } from './view-overview.js';
import { testsPane } from './view-tests-pane.js';
import type { ViewTests } from './view-tests.js';
import { historyTab, type History } from './view-history-tables.js';
import type { ViewRecord } from './view-record.js';
import { openSections, type Sections } from './view-raw.js';

/** What the page carries beside the record; each is drawn where it is there. */
export interface PageRead extends Pick<Beside, 'own' | 'grades' | 'change' | 'landed' | 'concurrent'> {
  /** The mainline series. */
  readonly history?: History | undefined;
  readonly evidence?: ReturnType<typeof evidencePane> | undefined;
  readonly recording?: string | undefined;
  readonly recordSize?: string | undefined;
  /** The checkout's packages, and where in them each recorded file is. */
  readonly map?: ViewMap | undefined;
  readonly under?: PlacedModules['under'] | undefined;
  /** The cases of every suite. */
  readonly tests?: ViewTests | undefined;
}

const scopedMap = (map: ViewMap | undefined) => map !== undefined && 'scope' in map && map.scope !== undefined ? map : undefined;

/** The Map is the home address of a report opened from a path. */
export function viewAddress(hash: string, map: ViewMap | undefined): string {
  return hash || (scopedMap(map) !== undefined ? '#map' : '');
}

/** The panes of `record`, recorded for `suite`, with what else the page read. */
export function panesOf(record: ViewRecord | undefined, suite: string, { history, map, under, tests, own, grades, change, landed, concurrent, evidence: sharedEvidence, recording, recordSize }: PageRead = {}): Panes {
  const scope = scopedMap(map);
  const shaped = tests === undefined ? undefined : testsPane(tests, suite, record?.cases,
    scope === undefined ? undefined : new Set(scope.packages.map((one) => one.package)));
  const modules = record?.coverage?.modules;
  const mapped = map === undefined ? undefined : mapPane(map, { held: modules === undefined || under === undefined ? undefined : { modules, under }, testsOf: shaped?.ofPackage, own, grades, change, landed, concurrent });
  if (record === undefined) return { tabs: mapped === undefined ? [] : [mapped.tab], detail: (kind, key) => mapped?.detail(kind, key) };
  const { coverage, cases, before, parts } = record;
  let sections: Sections | undefined;
  const raw = (): Sections => (sections ??= openSections(record.bytes));
  const tab = (id: string, label: string, tables: () => readonly Table[], facts: Tab['facts'] = () => []): Tab => ({ id, label, tables, facts });
  const tabs: Tab[] = [];
  const add = (id: string, label: string, table: Table | undefined, more: () => readonly Table[] = () => []): void => {
    if (table !== undefined) tabs.push(tab(id, label, () => [table, ...more()]));
  };
  const evidence = coverage === undefined ? undefined : sharedEvidence ?? evidencePane(coverage.evidence);
  const metadata = tab('run-metadata', 'Run metadata', () => [...(coverage?.machines === undefined ? [] : [coverage.machines]), ...parts.parts.flatMap((part) => (part.name === 'cases.last' ? part.tables : []))], () => [
      ['suite', suite],
      ['commit', coverage?.commit],
      ['instrumentation', coverage?.instrumentation],
      ['test files', coverage?.tests.count],
      ['modules', coverage?.modules.count],
      ['regions', coverage?.regions.count],
      ['cases', cases?.count],
      ['machines', coverage?.machinesUnread ?? record.machinesUnread],
      ['recording', recording],
      ['bytes', recordSize === undefined ? record.bytes.length : Number(recordSize)],
      ...parts.parts.filter((part) => part.name !== 'cases.last').flatMap((part) => part.facts),
    ]);
  tabs.push({
    ...tab('overview', 'Overview', () => []),
    element: () => runOverview(coverage?.evidence() ?? { coverage: [], cost: [] }, evidence !== undefined, {
      suite, commit: coverage?.commit, testFiles: coverage?.tests.count, cases: cases?.count,
      others: (tests?.suites ?? []).flatMap(({ name, cases: held }) => name === undefined || name === suite || held === 0 ? [] : [{ name, cases: held }]),
    }),
  });
  if (mapped !== undefined) tabs.push(mapped.tab);
  if (evidence !== undefined) tabs.push(evidence.tab);
  if (shaped !== undefined) tabs.push(shaped.tab);
  add('files', 'Test files', coverage?.tests);
  add('cases', 'Cases', cases?.tests);
  add('timeline', 'Timeline', coverage?.timeline ?? {
    id: 'timeline', label: 'Timeline', hint: 'the record gives no file starts', count: 0, columns: [],
  });
  add('modules', 'Modules', coverage?.modules);
  add('regions', 'Regions', coverage?.regions);
  add('preconditions', 'Preconditions', coverage?.preconditions);
  if (before !== undefined) add('before', 'Before the last run', before.tests, () => [before.regions]);
  for (const part of parts.parts) if (part.name !== 'cases.last' && part.tables.length > 0) tabs.push(tab(part.name, part.name, () => part.tables));
  tabs.push(metadata);
  if (history !== undefined) tabs.push(historyTab(history));
  tabs.push(tab('record', 'Record', () => [raw().table]));
  const about = (detail: Detail | undefined, more: readonly Table[]): Detail | undefined => (detail === undefined ? undefined : { ...detail, tables: [...detail.tables, ...more] });
  return {
    tabs,
    detail: (kind, key) => {
      const row = Number(key);
      switch (kind) {
        case 'evidence-measure':
          return evidence === undefined || (key !== 'cost' && key !== 'coverage') ? undefined : {
            title: evidence.tab.label, facts: [], tables: [], element: () => evidence.showMeasure(key),
          };
        case 'evidence-folder': {
          const separator = key.indexOf('/');
          const measure = key.slice(0, separator);
          return evidence === undefined || separator < 0 || (measure !== 'coverage' && measure !== 'cost') ? undefined : {
            title: evidence.tab.label, facts: [], tables: [], element: () => evidence.showFolder(key.slice(separator + 1), measure),
          };
        }
        case 'area':
        case 'package':
        case 'folder':
          return mapped?.detail(kind, key);
        case 'tier':
          return shaped?.detail(key);
        case 'test':
          return coverage?.testDetail(key);
        case 'module':
          return coverage?.moduleDetail(key);
        case 'region':
          return coverage?.regionDetail(row);
        case 'case': {
          const at = cases?.rowOf(key);
          return at === undefined ? undefined : about(cases!.testDetail(at), parts.ofCase(key));
        }
        case 'before-case': {
          const at = before?.rowOf(key);
          return at === undefined ? undefined : before!.testDetail(at);
        }
        case 'case-region':
          return inside(cases?.regions, row) ? cases!.regionDetail(row) : undefined;
        case 'before-case-region':
          return inside(before?.regions, row) ? before!.regionDetail(row) : undefined;
        case 'section':
          return raw().detail(key);
        default:
          return undefined;
      }
    },
  };
}

const inside = (table: Table | undefined, row: number): boolean => table !== undefined && row >= 0 && row < table.count;
