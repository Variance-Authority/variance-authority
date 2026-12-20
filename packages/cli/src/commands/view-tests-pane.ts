// compass: variance-authority.reach.crossings
/** The Tests tab, and the cases a row of it opens. */

import { address, type Detail, sorted, type Tab, type Table } from '@variance-authority/report/map';
import type { Cases } from './view-cases.js';
import { span } from './view-rows.js';
import { shapeElement, suiteName, type ChosenShape } from './view-tests-draw.js';
import { shapeOf, type Rows, type ViewTests } from './view-tests.js';

export interface TestsPane {
  readonly tab: Tab;
  /** The picture of the cases whose test file is in a package. */
  ofPackage(name: string): HTMLElement;
  /** What `tier/<size or time>/<row>` and `tier/<size or time>/<row>/<package>` open. */
  detail(key: string): Detail | undefined;
}

/** The pane of `tests`; a case of `suite`, whose record the page holds, opens in `opened`. */
export function testsPane(tests: ViewTests, suite: string, opened: Cases | undefined, visiblePackages?: ReadonlySet<string>): TestsPane {
  const chosen: ChosenShape = { rows: tests.unsized === undefined ? 'size' : 'time', width: 'count' };
  const held = tests.suites.findIndex(({ name }) => (name ?? '') === suite);
  const before = tests.suites.slice(0, held).reduce((sum, { cases }) => sum + cases, 0);
  const isOpen = (row: number): boolean => opened !== undefined && tests.suite[row] === held;
  const packageAt = (row: number): string | undefined => tests.packages[tests.filePackage[tests.file[row]!]!];
  const fileAt = (row: number): string => tests.files[tests.file[row]!]!;
  const table = (rows: readonly number[]): Table => ({
    id: 'tier',
    label: 'Cases',
    hint: 'the slowest first; a case and its test file open where the page holds the record of their suite',
    count: rows.length,
    columns: [
      { name: 'case', at: (row) => tests.name[rows[row]!], link: (row) => (isOpen(rows[row]!) ? address('case', opened!.idAt(rows[row]! - before)) : undefined) },
      { name: 'test file', at: (row) => fileAt(rows[row]!), link: (row) => (isOpen(rows[row]!) ? address('test', fileAt(rows[row]!)) : undefined) },
      { name: 'suite', at: (row) => suiteName(tests.suites[tests.suite[rows[row]!]!]!.name) },
      { name: 'package', at: (row) => packageAt(rows[row]!), link: (row) => {
        const name = packageAt(rows[row]!);
        return name === undefined || visiblePackages?.has(name) === false ? undefined : address('package', name);
      } },
      { name: 'took', as: 'ms', at: (row) => tests.took[rows[row]!] ?? undefined },
      { name: 'source files entered', at: (row) => tests.modules[rows[row]!] },
      ...(tests.unsized === undefined ? [{ name: 'packages entered', at: (row: number) => tests.reached[rows[row]!] }] : []),
    ],
  });
  return {
    tab: {
      id: 'tests',
      label: 'Tests',
      tables: () => [],
      facts: () => [
        ['cases', tests.name.length],
        ...tests.suites.flatMap(({ name, unread }) => (unread === undefined ? [] : [[`${suiteName(name)} is not drawn`, unread] as const])),
      ],
      element: () => shapeElement(tests, chosen),
    },
    ofPackage: (name) => shapeElement(tests, chosen, name),
    detail: (key) => {
      const [by = '', name = '', ...rest] = key.split('/');
      const within = rest.length === 0 ? undefined : rest.join('/');
      if (within !== undefined && !tests.packages.includes(within)) return undefined;
      const row = by === 'size' || by === 'time' ? shapeOf(tests, by satisfies Rows, within).find((one) => one.name === name) : undefined;
      if (row === undefined || (by === 'size' && tests.unsized !== undefined)) return undefined;
      const slowest = sorted(table(row.cases), Array.from(span(0, row.cases.length)), 4, true).map((at) => row.cases[at]!);
      return { title: `Cases ${by === 'size' ? 'that entered' : 'that took'} ${name}${within === undefined ? '' : `, in ${within}`}`, facts: [['cases', row.cases.length]], tables: [table(slowest)] };
    },
  };
}
