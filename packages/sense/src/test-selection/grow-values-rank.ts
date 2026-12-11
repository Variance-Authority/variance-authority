// compass: variance-authority.reach
/**
 * The order of a function's values section: its listed classes ranked first by
 * how many kinds of value the record saw at their subject, most first, then by
 * tier, then by line. A value the suite saw in several kinds comes from
 * something the function does not control, such as a lookup, a store or a
 * caller's data, so a kind it never saw there is the likelier to arrive. The
 * kinds are read from the classes the record showed, and from nothing else.
 */

import type { ParameterValues, UnhandedClass } from './grow-values.js';

/** The kind of a shown class: its family where it has one, else its name (`Object`, `QueryClient`). */
const KIND: ReadonlyMap<string, string> = new Map([
  ...['undefined', 'null'].map((one) => [one, 'nullish'] as const),
  ...['false', 'true'].map((one) => [one, 'boolean'] as const),
  ...['0', 'neg', 'num', 'NaN'].map((one) => [one, 'number'] as const),
  ...["''", 'str'].map((one) => [one, 'string'] as const),
  ...['Array(0)', 'Array(1)', 'Array(n)'].map((one) => [one, 'array'] as const),
]);

/**
 * The entries of a function's values in rank order. An entry that lists no class comes first, in its order; then each
 * run of one entry's classes, in rank order, so an entry whose classes another's part is listed once a run. The subject
 * of an entry is its parameter or path, its local by name, all of its guard sites together, or its call by its site.
 */
export function ranked(values: readonly ParameterValues[]): readonly ParameterValues[] {
  const subject = (one: ParameterValues): string => (one.site === undefined ? `\0${one.name}` : one.local === true ? `\0\0${one.name}` : one.site);
  const kinds = new Map<string, Set<string>>();
  for (const one of values) {
    const seen = kinds.get(subject(one)) ?? kinds.set(subject(one), new Set()).get(subject(one))!;
    for (const { class: shown } of one.handed) seen.add(KIND.get(shown) ?? shown);
  }
  const rows = values.flatMap((one, entry) => one.unhanded.map((row) => ({ entry, row, kinds: kinds.get(subject(one))!.size })));
  // A sort is stable: a tie keeps the entries' order, and the guards' within one.
  rows.sort((a, b) => b.kinds - a.kinds || a.row.tier - b.row.tier || a.row.line - b.row.line);
  const runs: { entry: number; rows: UnhandedClass[] }[] = [];
  for (const { entry, row } of rows) {
    const last = runs.at(-1);
    if (last?.entry === entry) last.rows.push(row);
    else runs.push({ entry, rows: [row] });
  }
  return [...values.filter((one) => one.unhanded.length === 0), ...runs.map(({ entry, rows: run }) => ({ ...values[entry]!, unhanded: run }))];
}
