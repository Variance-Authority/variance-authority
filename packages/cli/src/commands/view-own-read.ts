// compass: variance-authority.reach.crossings
/** What each package's own tests entered over every recorded suite, counted as `variance coverage --packages` counts it, for the page of `variance view`. */

import { keepsCases, type CountedSuite } from '@variance-authority/sense/test-selection';
import { messageOf } from '../config-values.js';
import { packageOwnership, packageRows, partCounter } from './coverage-packages.js';
import { readSource } from './coverage-source.js';
import { readExecutionIndex } from './execution-input.js';
import type { ViewMap } from './view-map.js';
import type { ViewOwn } from './view-own.js';

/** The counts over `recorded`, for a page that draws `map`; or why there are none. */
export async function readOwn(root: string, recorded: readonly { readonly suite?: string; readonly recording: string }[], map: ViewMap): Promise<ViewOwn> {
  // Nothing draws the counts without packages to compare.
  if ('unread' in map) return { unread: map.unread };
  if (map.packages.length < 2) return { unread: 'the repository is one package' };
  const kept = recorded.filter(({ recording }) => keepsCases(recording));
  if (kept.length === 0) return { unread: 'no suite recorded its cases' };
  try {
    const reading = await readSource(root, undefined, true);
    if ('missed' in reading) return { unread: reading.missed };
    const { entries = [], ownerOf } = reading;
    if (ownerOf === undefined) return { unread: 'the source index names no package' };
    const suites = await Promise.all(kept.map(async ({ suite, recording }): Promise<CountedSuite> => ({ ...(suite === undefined ? {} : { name: suite }), index: await readExecutionIndex(recording) })));
    const ownership = packageOwnership(suites, ownerOf, entries);
    const loaded = new Set(ownership.map(({ owner }) => owner));
    // What the harness reaches changes which regions ran before any test, and neither figure here holds those.
    const count = partCounter(suites, undefined);
    const rows = packageRows(entries.flatMap((entry) => ('missed' in entry || !loaded.has(entry.from) ? [] : [{ from: entry.from, own: count(entry.own) }])), ownership);
    return { packages: Object.fromEntries(rows.filter(({ regions }) => regions > 0).map(({ from, regions, run, own }) => [from, { regions, any: run, own }])) };
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
