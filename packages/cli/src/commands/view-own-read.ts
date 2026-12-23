// compass: variance-authority.reach.crossings
/** What each package's own tests entered over every recorded suite, counted as `variance coverage --packages` counts it, for the page of `variance view`. */

import type { ViewMap, ViewOwn } from '@variance-authority/report/map';
import { existsSync } from 'node:fs';
import { packageOwner } from '@variance-authority/sense/packages';
import { keepsCases } from '@variance-authority/sense/cases';
import { withoutTests, type CountedSuite } from '@variance-authority/sense/coverage-count';
import { messageOf } from '../config-values.js';
import { countEntries, packageOwnership, packageRows } from './coverage-packages.js';
import { harnessOf, readTree } from './coverage-source.js';
import { readExecutionIndex, type ReadIndex } from './execution-input.js';

/** Where a suite's record would lie. */
export interface Located {
  readonly suite?: string;
  readonly kind?: NonNullable<CountedSuite['kind']>;
  readonly recording: string;
}

/** The suites of `recorded` whose record keeps its cases, and why each other record is left out; a suite with no record is in neither. */
export function keepingCases(recorded: readonly Located[]): { readonly kept: readonly Located[]; readonly left: readonly string[] } {
  const kept: Located[] = [];
  const left: string[] = [];
  for (const one of recorded) {
    const leave = (why: string) => void left.push(`${one.suite ?? 'the suite'}: its record ${why}`);
    try {
      const keeps = keepsCases(one.recording);
      if (keeps === true) kept.push(one);
      else if (keeps === undefined) leave('does not read');
      else if (existsSync(one.recording)) leave('keeps no cases');
    } catch (error) {
      leave(`could not be opened: ${messageOf(error)}`);
    }
  }
  return { kept, left };
}

/** What both counts of a page say where no record keeps cases. */
export const NO_CASES = 'no suite recorded its cases';

/** The counts over `recorded`, for a page that draws `map`; or why there are none. */
export async function readOwn(root: string, recorded: readonly Located[], map: ViewMap, read: ReadIndex = readExecutionIndex): Promise<ViewOwn> {
  // Nothing draws the counts without packages to compare.
  if ('unread' in map) return { unread: map.unread };
  if (map.packages.length < 2) return { unread: 'the repository is one package' };
  const { kept, left } = keepingCases(recorded);
  if (kept.length === 0) return { unread: NO_CASES };
  try {
    const reading = await readTree(root, true);
    if ('missed' in reading) return { unread: reading.missed };
    const { ownerOf } = reading;
    if (ownerOf === undefined || reading.entries === undefined) return { unread: 'the workspaces of package.json name no package the source index holds' };
    const suites = await Promise.all(kept.map(async ({ suite, recording }): Promise<CountedSuite> => ({ ...(suite === undefined ? {} : { name: suite }), index: await read(recording) })));
    const { entries, inOwnScope } = countEntries(reading.entries, suites, harnessOf(kept.map(({ recording }) => recording)));
    const ownership = packageOwnership(suites, ownerOf, inOwnScope);
    const loaded = new Set(ownership.map(({ owner }) => owner));
    const rows = packageRows(entries.filter((entry) => 'missed' in entry || loaded.has(entry.from)), ownership);
    const packages = Object.fromEntries(rows.filter(({ regions }) => regions > 0).map(({ from, regions, run, own }) => [from, { regions, any: run, own }]));
    // The map draws packages the count does not list, and one of those that ran is not one nothing recorded.
    const missed = new Map(entries.flatMap((entry) => ('missed' in entry ? [[entry.from, entry.missed] as const] : [])));
    const listed = new Set(entries.map(({ from }) => from));
    const heldBy = packageOwner(map.packages.map(({ directory }) => directory));
    const recordedIn = new Set(withoutTests(suites).flatMap(({ index }) => index.modules.map(({ file }) => heldBy(file))));
    const uncounted = Object.fromEntries(map.packages.flatMap(({ directory }) =>
      !recordedIn.has(directory) || packages[directory] !== undefined ? [] : [[directory, missed.get(directory) ?? (listed.has(directory) ? 'the source index holds no region of it' : 'the workspaces of package.json do not name it')]]));
    return { packages, uncounted, left };
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
