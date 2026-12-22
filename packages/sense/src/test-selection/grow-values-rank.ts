// compass: variance-authority.reach
/**
 * The order of a function's values section: its listed classes ranked first by
 * how many kinds of value the record saw at their subject, most first, then by
 * tier, then by line. A value the suite saw in several kinds comes from
 * something the function does not control, such as a lookup, a store or a
 * caller's data, so a kind it never saw there is the likelier to arrive. The
 * kinds are read from the classes the record showed, and from nothing else.
 * A class is one input to try, however many guards read its subject: it is
 * listed once a subject, where it ranks first.
 */

import { ONE_VALUE, kindOf } from './grow-values-classes.js';
import type { ParameterValues, UnhandedClass } from './grow-values.js';

/**
 * The entries of a function's values in rank order: each run of one entry's classes, so an entry whose classes
 * another's part is listed once a run. An entry that lists no class stays before the entry `valuesOf` put after it,
 * at that entry's first run, or at the end. The subject of an entry is its parameter or path, its local by where it
 * is declared, all of its guard sites together, else by its site alone, or its call by its site.
 */
export function ranked(values: readonly ParameterValues[]): readonly ParameterValues[] {
  const subject = (one: ParameterValues): string => (one.site === undefined ? `\0${one.name}` : one.local === true ? `\0\0${one.binding ?? one.site}` : one.site);
  const kinds = new Map<string, Set<string>>();
  for (const one of values) {
    const seen = kinds.get(subject(one)) ?? kinds.set(subject(one), new Set()).get(subject(one))!;
    for (const { class: shown } of one.handed) seen.add(kindOf(shown));
  }
  const rows = values.flatMap((one, entry) => one.unhanded.map((row) => ({ entry, row, kinds: kinds.get(subject(one))!.size })));
  // A sort is stable: a tie keeps the entries' order, and the guards' within one.
  rows.sort((a, b) => b.kinds - a.kinds || a.row.tier - b.row.tier || a.row.line - b.row.line);
  // Two values compared with share a class, and their arbitraries tell them apart; a class of one value needs none.
  const said = new Set<string>();
  const once = rows.filter(({ entry, row }) => {
    const asked = JSON.stringify([subject(values[entry]!), ONE_VALUE.has(row.class) ? row.class : row.arbitrary ?? row.class]);
    return !said.has(asked) && said.add(asked);
  });
  const listing = new Set(once.map(({ entry }) => entry));
  const runs: { entry: number; rows: UnhandedClass[] }[] = [];
  for (const { entry, row } of once) {
    const last = runs.at(-1);
    if (last?.entry === entry) last.rows.push(row);
    else runs.push({ entry, rows: [row] });
  }
  // Each entry of no class waits for the next entry `valuesOf` put after it that lists one.
  const before = new Map<number, ParameterValues[]>();
  let waiting: ParameterValues[] = [];
  values.forEach((one, entry) => {
    if (!listing.has(entry)) waiting.push(one.unhanded.length === 0 ? one : { ...one, unhanded: [] });
    else {
      before.set(entry, waiting);
      waiting = [];
    }
  });
  const out: ParameterValues[] = [];
  for (const { entry, rows: run } of runs) {
    out.push(...(before.get(entry) ?? []), { ...values[entry]!, unhanded: run });
    before.delete(entry);
  }
  out.push(...waiting);
  return out;
}
