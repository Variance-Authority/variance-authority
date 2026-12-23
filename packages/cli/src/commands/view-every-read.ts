// compass: variance-authority.reach.crossings
/** The figures of every recorded suite together, counted as `variance coverage` counts them in any text, for the page of `variance view`. */

import type { ViewMap } from '@variance-authority/report/map';
import { readFileSync } from 'node:fs';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { rawRecord } from '@variance-authority/sense/cases';
import { recordedCommit } from '@variance-authority/sense/coverage';
import { countCoverage, countCoverageByFile, type CountedSuite } from '@variance-authority/sense/coverage-count';
import { readSource, within } from './coverage-source.js';
import type { ReadIndex } from './execution-input.js';
import type { EverySuite, EveryRead } from './view-every.js';
import type { EvidenceFile } from './view-evidence-data.js';
import { placedPaths } from './view-map-read.js';
import { keepingCases, type Located } from './view-own-read.js';
import { openRecord } from './view-record.js';

/** The records of `declared` read together, or the one to show alone; and why each other suite is left out. */
export type EveryReading = { readonly every: EveryRead } | { readonly only: Located; readonly left: readonly string[] };

/** The combined figures of `declared`, over what the entry points `root` declares reach; `first` is shown alone where no record can be counted. */
export async function readEvery(root: string, declared: readonly Located[], first: Located, read: ReadIndex): Promise<EveryReading> {
  const { kept, left: unread, missing } = await keepingCases(declared, read);
  const unrecorded = missing.map((suite) => `${suite}: nothing is recorded`);
  if (kept.length < 2) {
    const only = kept[0] ?? first;
    const others = await keepingCases(declared.filter(({ recording }) => recording !== only.recording), read);
    return { only, left: [...others.left, ...unrecorded] };
  }
  const left = [...unread, ...unrecorded];
  const opened = await Promise.all(kept.map(async ({ suite, kind, recording }) => ({
    suite,
    kind,
    index: await read(recording),
    commit: await recordedCommit(recording),
    cost: openRecord(rawRecord(readFileSync(recording))).coverage?.evidence().cost ?? [],
  })));
  const source = await readSource(root, undefined);
  const scope = 'missed' in source ? undefined : source.scope;
  const counted = opened.map(({ suite, kind, index }): CountedSuite => ({
    ...(suite === undefined ? {} : { name: suite }), ...(kind === undefined ? {} : { kind }), index: within(index, scope),
  }));
  const { regions, run, unjoined, suites } = countCoverage(counted);
  const ranBy = counted.map((suite) => countCoverageByFile([suite]));
  return { every: {
    regions,
    run,
    unjoined,
    suites: suites.map((suite, at): EverySuite => {
      const { index } = counted[at]!;
      const { commit } = opened[at]!;
      return {
        name: suite.name ?? '',
        ...(suite.kind === undefined ? {} : { kind: suite.kind }),
        run: suite.run,
        cases: index.tests.length,
        testFiles: new Set(index.tests.map(({ file }) => file)).size,
        ...(commit === undefined ? {} : { commit }),
      };
    }),
    left,
    ...('missed' in source ? { sourceMissed: source.missed } : {}),
    modules: [...countCoverageByFile(counted)].map(([path, file]) => ({
      path,
      regions: file.regions,
      run: file.run,
      by: ranBy.flatMap((files, at) => ((files.get(path)?.run ?? 0) > 0 ? [suites[at]!.name ?? ''] : [])),
    })).sort((a, b) => codeUnitOrder(a.path, b.path)),
    tests: costOf(opened.map(({ cost }, at) => ({ suite: suites[at]!.name ?? '', cost }))),
  } };
}

/** Each test file once, with what it cost in every suite that ran it: known only where each of them timed it. */
function costOf(suites: readonly { readonly suite: string; readonly cost: readonly EvidenceFile[] }[]): EveryRead['tests'] {
  const files = new Map<string, EveryRead['tests'][number]>();
  for (const { suite, cost } of suites) {
    for (const { path, weight, before } of cost) {
      const held = files.get(path);
      files.set(path, held === undefined ? { path, weight, before, by: [suite] } : {
        path,
        weight: bothOf(held.weight, weight),
        before: bothOf(held.before, before),
        by: [...held.by, suite],
      });
    }
  }
  return [...files.values()].sort((a, b) => codeUnitOrder(a.path, b.path));
}

const bothOf = (a: number | undefined, b: number | undefined): number | undefined => (a === undefined || b === undefined ? undefined : a + b);

/** Where in `map` each source file of `every` is, as a record's files are placed. */
export const placedEvery = (map: ViewMap, every: EveryRead, whole: ViewMap) => placedPaths(map, every.modules.map(({ path }) => path), whole);
