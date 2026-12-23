/// <depends path="../../../../cli/src/bin.ts" />
// compass: variance-authority.reach.crossings
/**
 * The page paths of a walk's cases: each test visits one path per label it
 * hits, `/` and the label, and there enters the regions the label stands in.
 * Every region a label stands on is so on the paths the fixture says, and a
 * region a carry gave a case by inheritance is on none.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { visitedRegions } from '../case-readings.js';
import { caseSectionsAt } from '../case-record.js';
import { visitsOverIndex, type CaseVisits } from '../case-visits.js';
import { BIN, caseOf, cliEnv, indexedByCli, SUBJECT, type Walk } from './carry-contract.js';
import { labelsBy, regionsOf } from './carry-regions.js';

/** The visits of `tests` over the subject's regions: `labels` stand in each, and `entered` are the tests that entered it. */
export function visitsIn(
  walk: Walk,
  tests: readonly string[],
  regions: readonly { readonly labels: readonly string[]; readonly entered: readonly string[] }[],
): readonly (CaseVisits | undefined)[] {
  // The regions each label stands in, in order, so a path's hits are one lookup.
  const holding = new Map<string, number[]>();
  for (const [at, { labels }] of regions.entries()) {
    for (const label of labels) {
      const held = holding.get(label);
      if (held === undefined) holding.set(label, [at]);
      else if (held.at(-1) !== at) held.push(at);
    }
  }
  return visitsOverIndex(
    tests.map((test) => walk.hits[test]!.map((label) => ({
      path: `/${label}`,
      modules: [{ id: SUBJECT, hits: holding.get(label) ?? [] }],
    }))),
    [{ id: SUBJECT, ordinals: regions.map((_, at) => at), blocks: regions.map(({ entered }) => ({ crossings: entered.map((test) => ({ test: tests.indexOf(test) })) })) }],
  );
}

/** Each path a test's case visited, with the labelled regions that ran on it; `''` holds those on no path that is known. */
export type Paths = Readonly<Record<string, readonly string[]>>;

/** The labels of the regions, each by its lines at HEAD, that `on` holds. */
function labelled(walk: Walk, ran: readonly { readonly startLine: number; readonly endLine: number }[]): readonly string[] {
  const byLines = labelsBy(regionsOf(walk.text), (block) => `${block.startLine}-${block.endLine}`);
  return ran.flatMap(({ startLine, endLine }) => {
    const label = byLines.get(`${startLine}-${endLine}`);
    return label === undefined ? [] : [label];
  });
}

/** The paths of `test`'s case as the record holds them, opened from disk. */
export async function pathsInProcess(walk: Walk, test: string): Promise<Paths> {
  const visited = visitedRegions(caseSectionsAt(walk.coverageFile).index!, caseOf(test))!;
  const on = (held: (visits: readonly number[]) => boolean) =>
    labelled(walk, visited.regions.filter((region) => held(region.on)).map(({ region: [, , , startLine, endLine] }) => ({ startLine, endLine })));
  return {
    ...Object.fromEntries(visited.paths.map((path, visit) => [path, on((visits) => visits.includes(visit))])),
    '': on((visits) => visits.length === 0),
  };
}

/** The same paths as `variance story` answers them in a process of its own. */
export async function pathsByCli(walk: Walk, test: string): Promise<Paths> {
  await indexedByCli(walk);
  const { stdout } = await promisify(execFile)(process.execPath, [BIN, 'story', '--file', test, '--name', 'runs', '--format', 'json'], {
    cwd: walk.root, env: cliEnv(walk), maxBuffer: 64 * 1024 * 1024,
  });
  const { explained } = JSON.parse(stdout) as { readonly explained: { readonly paths: readonly Ran[]; readonly pathless: Omit<Ran, 'path'> } };
  return {
    ...Object.fromEntries(explained.paths.map(({ path, regions }) => [path, labelled(walk, regions)])),
    '': labelled(walk, explained.pathless.regions),
  };
}

interface Ran {
  readonly path: string;
  readonly regions: readonly { readonly startLine: number; readonly endLine: number }[];
}
