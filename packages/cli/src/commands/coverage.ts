// compass: variance-authority.reach.crossings
/**
 * `variance coverage`: how much of what the suites loaded each suite ran, and
 * the regions that changed it since the base.
 *
 * Every number is a count `sense` takes over case indexes a run already wrote
 * (ADR-0081). This file finds the records and their bases and nothing else:
 * which suites exist is the root config's, where each records is sense's, and
 * the base is the record the suite's mainline published, which is the one
 * `review` reads — or the one `--against` names, for one record.
 *
 * The answer arrives with a comparison only when every counted suite has a
 * base. The ratio at the base is taken over the regions every base loaded, so a
 * base missing for one suite changes the denominator of all the others, and an
 * arrow drawn over it would compare two different totals.
 */

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { coverageAtDistance, countCoverage, coverageBridges, coverageChange, coverageFanIn, deferrableImports, earnedCoverage, loadUses, moduleState, testHops, type Bridges, type BridgesRecord, type CountedSuite, type CoverageCount, type DeferrableImports, type EarnedCoverage, type FanIn, type LoadAsk, type LoadUses, type ModuleState, type OwnedFile, type SuiteChange, type TestHops } from '@variance-authority/sense/coverage-count';
import { recordedCommit } from '@variance-authority/sense/coverage';
import { declaredSuites, type DeclaredSuite, type SuiteKind } from '@variance-authority/sense/suites';
import { keepsCases } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import type { ParsedCoverage } from '../coverage-args.js';
import { asOperator } from '../as-operator.js';
import { OperatorError } from '../exit.js';
import { selectedRecordOf } from './mainline-selected.js';
import { parseAtDistance } from './select-leg.js';
import { diffFromBase } from './base-diff.js';
import { baseCommit } from './covering-motion.js';
import { coverageSource, harnessOf, readSource, readWithin, type CoverageSource, type MissedEntry } from './coverage-source.js';
import { countEntries, packageOwnership, type CountedEntry } from './coverage-packages.js';
import { mainlineBase, mainlineMissed } from './mainline-base.js';
import type { textOver } from './coverage-over-text.js';
import { importsOf, indexUpToCheckout } from './source-graph.js';
import { coverageSessions, type CoverageSessions } from './coverage-sessions.js';
import { nothingRecorded, recordToRead } from './suite-record.js';

/** How many imports `--deferrable-imports` names, in every format: only the largest are worth a change. */
const NAMED_IMPORTS = 20;

/** One suite's record and its base, or why it has neither. */
export interface CoverageSuite {
  /** Absent for the one record of a repository that declares no suites. */
  readonly suite?: string;
  readonly kind?: SuiteKind;
  /** The case index counted. Absent when the suite has no record: it is unrecorded, never 0%. */
  readonly from?: string;
  /** The commit the record was made at, when it says. */
  readonly recorded?: string;
  /** Where the base came from, the commit it was recorded at, and what changed the count since. */
  readonly base?: { readonly from: string; readonly commit: string; readonly change: SuiteChange };
  /** Why the suite has no base. Absent when it has one, and when it has no record to compare. */
  readonly baseMissed?: string;
}

export interface Coverage {
  /** `HEAD`, when the root is in a checkout. */
  readonly at?: string;
  /** Every recorded suite counted over the regions any of them loaded. */
  readonly count: CoverageCount;
  /** In declaration order, recorded or not. */
  readonly suites: readonly CoverageSuite[];
  /** The same count over every base. Absent unless every recorded suite has one. */
  readonly base?: CoverageCount;
  /** The source in scope, with the files no suite recorded. Absent when the source index could not be read. */
  readonly source?: CoverageSource;
  /** Why `source` is absent. */
  readonly sourceMissed?: string;
  /** Each package with `--packages`, or each directory the root config declares entry points for, counted over its own files and over everything it reaches. Absent with `--from`. */
  readonly entries?: readonly (CoverageEntry | MissedEntry)[];
  /**
   * With `--packages`, every recorded file but a test file, with how many of
   * its regions its own package's tests ran and how many only other packages'
   * tests did. A file in no listed package belongs to `.`, the root. Test
   * files are left out, so these regions are fewer than the count above.
   */
  readonly ownership?: readonly OwnedFile[];
  /**
   * With `--packages`, each suite's regions in and out, and every suite's
   * joined: in when a test of the region's own package called into it from at
   * most one import hop, out when any other test did. Test files are left out,
   * as in `ownership`.
   */
  readonly earned?: EarnedCoverage;
  /**
   * With `--fan-in`, how many test files called into each region and each
   * file, per kind and per file, over the same regions and band as the count
   * above.
   */
  readonly fanIn?: FanIn;
  /**
   * With `--at-load`, what the recorded modules in scope called, constructed and
   * extended while they loaded, over every test file: a band narrows calls, and
   * nothing here is one a test made.
   */
  readonly atLoad?: LoadUses;
  /**
   * With `--module-state`, each top-level binding a recorded function in scope
   * writes: a band narrows tests, not what a function's text does.
   */
  readonly moduleState?: ModuleState;
  /**
   * With `--deferrable-imports`, each import only the top level of a file in
   * scope uses, over every test file: a band narrows calls, and no import here
   * waits for one.
   */
  readonly deferrableImports?: DeferrableImports;
  /**
   * With `--bridges`, the files recorded calls fan into and out of, over every
   * call the records hold: a band narrows tests, not calls. Only files
   * in scope are named.
   */
  readonly bridges?: Bridges;
  /** `--session`: the runs a person exported, set beside the records function by function. */
  readonly sessions?: CoverageSessions;
  /**
   * With `--at-distance`, the band every count above was narrowed to: a region
   * counts as run only when the nearest test file that ran it, across every
   * suite, is within the band of the region's module, so the bands partition
   * what ran. `to` is absent for an open end. `unplaced` names the test files
   * no walk could measure; `unmeasured` counts the regions only they ran, which
   * no band holds.
   */
  readonly atDistance?: { readonly from: number; readonly to?: number; readonly unplaced: readonly string[]; readonly unmeasured: number };
  /**
   * The files changed since the commit every base was recorded at, when no
   * counted suite loads any of them and no suite's count changed. Absent
   * whenever git or a record cannot say so, and whenever the change is
   * anything else: the whole count is then the answer.
   */
  readonly unloadedChange?: UnloadedChange;
}

/** A change no suite loads: the files git says changed, and since which commit. */
export interface UnloadedChange {
  readonly since: string;
  /** In code-unit order. */
  readonly files: readonly string[];
}

/** One directory counted on its own. */
export type CoverageEntry = CountedEntry;

/**
 * Count the records the request names, and compare them with their bases,
 * parting what each region ran over by text with `over`. A review passes none:
 * it counts what ran, never over which text, which is `variance coverage`'s.
 */
export async function coverage(request: ParsedCoverage, over: typeof textOver | undefined): Promise<Coverage> {
  const band = parseAtDistance(request.atDistance);
  const declared = asOperator(() => declaredSuites(request.root));
  const asked = request.suite === undefined ? declared : declared?.filter((one) => one.name === request.suite);
  if (request.suite !== undefined) asOperator(() => testCoverageFile(request.root, { suite: request.suite }));
  const counted: readonly (DeclaredSuite | undefined)[] = asked ?? [undefined];
  if (request.against !== undefined && counted.length > 1) {
    throw new OperatorError(
      `\`--against\` names one base, and the root variance.config.json declares ${counted.length} suites; ` +
        'pass `--suite <name>` to say which record it is the base of',
    );
  }

  // The split names the checkout's texts by the index, so it brings the index up to the checkout first;
  // one it could not is read as it stands, and names no text the checkout holds.
  const notUpdated = over === undefined ? undefined : await indexUpToCheckout(request.root);
  // Read first: `--from` narrows every record counted below to the files it reaches.
  const reading = await readSource(request.root, request.from, request.packages === true);
  const names = 'missed' in reading
    ? { missed: reading.missed }
    : notUpdated === undefined ? { get: (file: string) => reading.tree.name(file) ?? undefined } : { missed: notUpdated };
  if ('missed' in reading && request.from !== undefined) {
    throw new OperatorError(`\`--from ${request.from}\` is answered by the source index, and ${reading.missed}`);
  }
  const scope = 'missed' in reading ? undefined : reading.scope;
  // The import graph, when a band or the in and out count asks how far each test is. It is still
  // the graph JavaScript builds from every record (#1618), the one read of records `coverage` keeps.
  const measured = request.atDistance !== undefined || ('ownerOf' in reading && reading.ownerOf !== undefined)
    ? await importsOf(request.root)
    : undefined;
  const suites: CoverageSuite[] = [];
  const now: CountedSuite[] = [];
  const bases: CountedSuite[] = [];
  // Every file a counted suite loads: the modules it instrumented, its test
  // files, and what every test rests on. Unscoped, because `--from` narrows
  // the count, not what the suites load.
  const loaded = new Set<string>();
  /** The records counted, with the commit each was cut at. */
  const cuts: LoadAsk['records'][number][] = [];
  const recordings: BridgesRecord[] = [];
  const fetches: string[] = [];
  for (const one of counted) {
    const named = one === undefined ? {} : { suite: one.name, kind: one.kind };
    // The record and everything read beside it come from one cache layer: the
    // nearest that holds it, which in a checkout that has not run is the
    // mainline's as last fetched here, else, in a worktree, the primary
    // checkout's. A run over uncommitted edits here is read over it, as `covering` reads it.
    const { file: held, fetchCommand } = await selectedRecordOf(request.root, one?.name, one);
    const from = await recordToRead(request.root, one?.name, held);
    if (!keepsCases(from)) {
      if (fetchCommand !== undefined) fetches.push(fetchCommand);
      suites.push(named);
      continue;
    }
    // Journeys are prepared from the commits' record wherever there is one, and are read against no other.
    recordings.push({ ...(one === undefined ? {} : { suite: one.name }), recording: existsSync(held) ? held : from });
    // Only the modules in scope are read: what the suite loads outside it is named, never counted.
    const { index, files } = await readWithin(from, scope);
    for (const file of files) loaded.add(file);
    for (const test of index.tests) loaded.add(test.file);
    const recorded = await recordedCommit(from);
    cuts.push({ snapshot: from, ...(recorded === undefined ? {} : { cut: recorded }) });
    // Over which text each region ran: a region's answer is its own file's, so the scope asks it of no other.
    now.push({
      ...(one === undefined ? {} : { name: one.name, kind: one.kind }), index,
      ...(over === undefined ? {} : { textOf: await over(request.root, from, recorded, index, names) }),
    });
    const found = request.atDistance === undefined
      ? await baseOf(request, one)
      : { missed: 'no base: `--at-distance` measures import hops on the graph of the tree as it is now, and the base ran on another' };
    if ('missed' in found) {
      suites.push({ ...named, from, ...(recorded === undefined ? {} : { recorded }), baseMissed: found.missed });
      continue;
    }
    const { index: base } = await readWithin(found.from, scope);
    const { commit, diff } = await diffFromBase(found.commit, request.root, found);
    bases.push({ ...(one === undefined ? {} : { name: one.name, kind: one.kind }), index: base });
    suites.push({
      ...named,
      from,
      ...(recorded === undefined ? {} : { recorded }),
      base: {
        from: found.from,
        commit,
        change: coverageChange(base, index, { diff }),
      },
    });
  }

  if (now.length === 0) {
    const refused = nothingRecorded(request.root, declared === undefined ? undefined : counted.map((one) => one!.name));
    const [{ GapRefusal }, { unrecordedGap }] = await Promise.all([
      import('./evidence-gap.js'),
      import('./refusal-gap.js'),
    ]);
    throw new GapRefusal(refused.message, {
      kind: 'unrecorded',
      gap: unrecordedGap(`\`${request.root}\``, fetches),
    });
  }
  // Every suite at once: a region is in the band of its nearest test in any of them.
  const walked: TestHops | undefined = measured === undefined ? undefined : testHops(now.map((one) => one.index), { relations: measured.relations });
  // In and out are a distance split of their own: out is any other test, so they count every crossing, band or not.
  const unbanded = [...now];
  const narrowed = band === undefined || walked === undefined
    ? { indexes: now.map((one) => one.index), unplaced: [], unmeasured: 0 }
    : coverageAtDistance(now.map((one) => one.index), band, walked);
  narrowed.indexes.forEach((index, at) => (now[at] = { ...now[at]!, index }));
  const at = await head(request.root);
  const count = countCoverage(now);
  const indexes = now.map((one) => one.index);
  const records = cuts.map((one) => one.snapshot);
  const harness = harnessOf(records);
  const listed = 'missed' in reading || reading.entries === undefined ? undefined : countEntries(reading.entries, now, harness);
  for (const entry of harness) loaded.add(entry);
  const unloadedChange = await changeNoSuiteLoads(request.root, suites, loaded);
  const imports = measured ?? (request.bridges === true || request.deferrableImports === true ? await importsOf(request.root) : undefined);
  return {
    ...(at === undefined ? {} : { at }),
    count,
    suites,
    ...(bases.length === now.length ? { base: countCoverage(bases) } : {}),
    ...(unloadedChange === undefined ? {} : { unloadedChange }),
    ...(request.fanIn === true ? { fanIn: coverageFanIn(now) } : {}),
    ...(request.atLoad === true ? { atLoad: loadUses(request.root, { records: cuts, harness, ...('missed' in reading ? {} : { reaches: (entries, files) => reading.tree.harnessReaches(entries, files) }), ...(scope === undefined ? {} : { scope }) }) } : {}),
    ...(request.moduleState === true ? { moduleState: moduleState(request.root, now, cuts) } : {}),
    ...(request.deferrableImports === true ? {
      deferrableImports: deferrableImports(request.root, {
        records: await Promise.all(records.map((file) => readFile(file))),
        // Not `reading.tree`: that one is read before the index is brought up to the checkout, and is absent when the reading is missed.
        tree: await imports!.tree(), relations: imports!.relations, limit: NAMED_IMPORTS, ...(scope === undefined ? {} : { scope }),
      }),
    } : {}),
    ...(request.bridges === true ? { bridges: await coverageBridges(request.root, recordings, imports!.relations, scope) } : {}),
    ...(request.sessions === undefined ? {} : { sessions: await coverageSessions(request.root, request.sessions, request.served, records) }),
    ...(band === undefined ? {} : {
      atDistance: {
        from: band.from,
        ...(band.to === Number.MAX_SAFE_INTEGER ? {} : { to: band.to }),
        unplaced: narrowed.unplaced,
        unmeasured: narrowed.unmeasured,
      },
    }),
    ...('missed' in reading
      ? { sourceMissed: reading.missed }
      : {
          source: coverageSource(reading, indexes, count, harness),
          ...(listed === undefined ? {} : {
            entries: listed.entries,
            ...(reading.ownerOf === undefined ? {} : {
              // Under a band the band is the distance: the hop columns would only repeat it.
              ownership: packageOwnership(now, reading.ownerOf, listed.inOwnScope, band === undefined ? walked : undefined),
              ...(walked === undefined ? {} : { earned: earnedCoverage(unbanded, reading.ownerOf, walked) }),
            }),
          }),
        }),
  };
}

/** The base a suite is compared with: `--against`, or its mainline's published record. */
async function baseOf(
  request: ParsedCoverage,
  suite: DeclaredSuite | undefined,
): Promise<{ readonly from: string; readonly commit?: string; readonly name: string } | { readonly missed: string }> {
  if (request.against !== undefined) {
    const commit = await baseCommit(request.against);
    return { from: request.against, ...(commit === undefined ? {} : { commit }), name: `The base \`${request.against}\`` };
  }
  const shared = await mainlineBase(request.root, suite);
  if (shared === undefined) {
    return {
      missed: suite === undefined
        ? 'no base: pass `--against <record>`'
        : `no base: "${suite.name}" is not given to the share, so pass \`--suite ${suite.name} --against <record>\``,
    };
  }
  if ('miss' in shared) return { missed: `no base: ${mainlineMissed(shared)}` };
  if (shared.cases === undefined) {
    return { missed: `no base: mainline ${shared.mainline} published no per-case index of "${shared.suite}"${shared.casesUnread === undefined ? '' : `: ${shared.casesUnread}`}` };
  }
  return { from: shared.cases, commit: shared.commit, name: `The record mainline ${shared.mainline} published of "${shared.suite}"` };
}

/**
 * The files changed since the one commit every base was recorded at, when no
 * counted suite loads any of them and no suite's count changed. Git says what
 * changed, the working tree included; the records say what the suites load.
 * A declared suite with no record, bases at two commits, a git that cannot
 * answer, no changed file, or one changed file a suite loads: each leaves the
 * answer to the whole count.
 */
async function changeNoSuiteLoads(
  root: string,
  suites: readonly CoverageSuite[],
  loaded: ReadonlySet<string>,
): Promise<UnloadedChange | undefined> {
  const bases = suites.map((suite) => suite.base);
  if (bases.length === 0 || bases.some((base) => base === undefined || !unchanged(base.change))) return undefined;
  const commits = new Set(bases.map((base) => base!.commit));
  const [since] = commits;
  // Every base's commit is an object name `diffFromBase` found in this clone, so
  // nothing that could be read as an option reaches git.
  if (commits.size !== 1 || since === undefined) return undefined;
  let names: string;
  try {
    // `-z`: without it git quotes a path with unusual characters, and a quoted
    // path never matches the name a record lists.
    names = (await promisify(execFile)('git', ['diff', '--name-only', '--no-renames', '-z', since], { cwd: root })).stdout;
  } catch {
    return undefined;
  }
  const files = names.split('\0').filter((file) => file !== '').sort();
  if (files.length === 0 || files.some((file) => loaded.has(file))) return undefined;
  return { since, files };
}

/** Whether a suite's count is the base's, part for part. */
function unchanged(change: SuiteChange): boolean {
  return change.gained === 0 && change.lost === 0 && change.hidden === 0 && change.thinned === 0 && change.unmeasured === 0 && change.unknownBefore === 0 &&
    change.written.regions === 0 && change.deleted.regions === 0 && change.unplaced.base.regions === 0 &&
    change.arrived.files.length === 0 && change.departed.files.length === 0 &&
    change.testFiles.every((file) => file.entered.length === 0 && file.left.length === 0);
}

async function head(root: string): Promise<string | undefined> {
  try {
    return (await promisify(execFile)('git', ['rev-parse', 'HEAD'], { cwd: root })).stdout.trim();
  } catch {
    return undefined;
  }
}
