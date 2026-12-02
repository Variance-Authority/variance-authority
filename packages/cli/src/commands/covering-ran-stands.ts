// compass: variance-authority.reach
/**
 * The stands of a `covering` answer's freshness reading (`covering-ran.ts`):
 * the named cases of each test file grouped by the runs they last ran in, one
 * stand per runs and verdict, and each stand's verdict of which text of every
 * file it is judged on it ran over (`ranOver`).
 */

import { digestString } from '@variance-authority/core/format';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { lastRunsOf, ranOver, type CasesLastRan, type ExecutionTest, type HeldNames, type NotHeld, type RanOver, type TestPlace } from '@variance-authority/sense/test-selection';
import { regionVerdict, type Evidence, type Region } from './covering-ran-evidence.js';
import type { Names } from './covering-ran-names.js';
import type { Landed, RanStand } from './covering-ran.js';

/** The asked files one test file is judged on, each with its held text, its names, and whether the test file holds it as a precondition. */
export type Judged = ReadonlyMap<string, { readonly text: string; readonly names: Names; readonly precondition: boolean }>;

/** Some of one test file's named cases and the runs they may have last run in (`lastRunsOf`). */
export interface Unit extends CasesLastRan {
  readonly test: string;
}

/** The named cases of `test`, placed at `place`, grouped by the runs each last ran in: one unit when they all agree. */
export function unitsOf(place: TestPlace, test: string, cases: readonly ExecutionTest[] | undefined): readonly Unit[] {
  return lastRunsOf(place, test, cases).map((part) => ({ test, ...part }));
}

/**
 * One stand per runs and verdict, its test files in code-unit order; a part of
 * a test file whose cases ran apart is a stand of its own. Runs are told apart
 * by what the record says of them, so test files placed alike stand together.
 */
export function standsOf(units: readonly Unit[], verdict: (unit: Unit) => Verdict): RanStand[] {
  const together = new Map<string, { readonly runs: readonly TestPlace[]; readonly verdict: Verdict; readonly tests: string[] }>();
  const apart: RanStand[] = [];
  for (const unit of units) {
    const its = verdict(unit);
    if (unit.cases !== undefined) {
      apart.push({ ...standOf(unit.runs, [unit.test]), cases: unit.cases, ...its });
      continue;
    }
    const key = JSON.stringify([unit.runs.map((run) => [run.commit, run.assumed, run.first, run.latest, run.runs, run.texts]), its]);
    const group = together.get(key) ?? { runs: unit.runs, verdict: its, tests: [] };
    group.tests.push(unit.test);
    together.set(key, group);
  }
  return [...[...together.values()].map((group) => ({ ...standOf(group.runs, [...new Set(group.tests)].sort(codeUnitOrder)), ...group.verdict })), ...apart];
}

/** Where and when `tests` last ran: the run that last ran their cases, and the later runs in part that may have. */
function standOf(runs: readonly TestPlace[], tests: readonly string[]): RanStand {
  const [place, ...later] = runs as [TestPlace, ...TestPlace[]];
  return {
    ...commitOf(place),
    ...(place.assumed === true ? { assumed: true as const } : {}),
    tests,
    ...landedOf(place),
    ...(later.length === 0 ? {} : { partly: later.map((part) => ({ ...commitOf(part), ...landedOf(part) })) }),
  };
}

function commitOf(place: TestPlace): { readonly commit?: string } {
  return place.commit === undefined ? {} : { commit: place.commit };
}

function landedOf(place: TestPlace): { readonly landed?: Landed } {
  if (place.first === undefined || place.latest === undefined) return {};
  return { landed: { first: place.first, latest: place.latest, ...(place.runs === undefined ? {} : { runs: place.runs }) } };
}

/** The verdict of one stand: `files`, `text`, `other`, `absent`, `held`, `unknown` and `region` of {@link RanStand}. */
export type Verdict = Pick<RanStand, 'files' | 'text' | 'base' | 'other' | 'absent' | 'held' | 'unknown' | 'region'>;

/**
 * One unit's verdict for each file it is judged on, its held text against the
 * text each run its cases may have last run in ran over (`ranOver`). Every
 * file is said: one whose text is not known hides no other's verdict, and none
 * hides it. `asked` is how many asked files are held, so `files` is named only
 * when the unit is judged on fewer.
 */
export function verdictOf(unit: Unit, judged: Judged, asked: number, evidence: Evidence, region: Region, bases: Bases | undefined): Verdict {
  if (judged.size === 0) return {};
  const files = judged.size === asked ? {} : { files: [...judged.keys()] };
  const same: string[] = [];
  const base: string[] = [];
  const other: string[] = [];
  const absent: string[] = [];
  const unknown: string[] = [];
  let regional: RanStand['region'];
  for (const [file, { text, names, precondition }] of judged) {
    if ('unknown' in names) {
      unknown.push(names.unknown);
      continue;
    }
    const atBase = bases?.names.get(file);
    const rans = unit.runs.map((run): RanOver | 'base' => {
      const ran = ranOver(run, unit.test, file, names, evidence, precondition);
      // A run over another text than the held one ran over the base's when `ranOver` tells the base's names as its text.
      if (atBase === undefined || typeof ran !== 'object' || !('text' in ran)) return ran;
      return ranOver(run, unit.test, file, atBase, bases!.evidence, precondition) === 'held' ? 'base' : ran;
    });
    const unread = rans.flatMap((ran) => (typeof ran === 'object' && 'unknown' in ran ? [ran.unknown] : []));
    if (unread.length > 0) unknown.push(unread[0]!);
    else if (rans.every((ran) => ran === 'held')) same.push(file);
    else if (rans.every((ran) => ran === 'base')) base.push(file);
    // A later run in part that does not say which cases it ran holds some of the
    // file's cases, so runs that ran over the asked text and runs that did not
    // leave no text its cases ran over; so do runs over the diff's base and another.
    else if (rans.some((ran) => ran === 'held' || ran === 'base')) unknown.push(apart(file));
    else if (rans.every((ran) => ran === 'absent')) absent.push(file);
    else {
      other.push(file);
      if (judged.size !== 1) continue;
      const overs = rans.filter((ran): ran is NotHeld => ran === 'absent' || (typeof ran === 'object' && 'text' in ran));
      const regions = overs.map((over) => regionVerdict(region, { name: names.blob, text }, over, file, evidence));
      regional = regions.find((one) => typeof one === 'object') ?? (regions.every((one) => one === regions[0]) ? regions[0] : { unknown: apart(file) });
    }
  }
  if (same.length === judged.size) return { ...files, text: 'held' };
  return {
    ...files,
    ...(other.length > 0 || absent.length > 0 ? { text: 'other' as const } : base.length > 0 ? { text: 'base' as const } : {}),
    ...(same.length === 0 ? {} : { held: same }),
    ...(base.length === 0 ? {} : { base }),
    ...(other.length === 0 ? {} : { other }),
    ...(absent.length === 0 ? {} : { absent }),
    ...(regional === undefined ? {} : { region: regional }),
    ...(unknown.length === 0 ? {} : { unknown: [...new Set(unknown)].join('; ') }),
  };
}

/**
 * The diff's base as `ranOver` is asked of it in place of the held text: each
 * asked file's names there, and the evidence with the test files whose
 * precondition row records another text than the base's.
 */
export interface Bases {
  readonly names: ReadonlyMap<string, HeldNames>;
  readonly evidence: Evidence;
}

/**
 * Each asked file the diff's base holds, by the names `ranOver` tells a text
 * by, as the held text's are: git's blob name there, the rows' digest where
 * the record's rows were cut from that blob (`cut`), and the digest of its
 * text where it was read, which it is wherever it is not the held text. And
 * the evidence, with `ranOther` read against the base's texts.
 */
export function basesOf(
  evidence: Evidence,
  base: string,
  cut: ReadonlyMap<string, { readonly blob: string; readonly digest: string }>,
  ranOther: ReadonlyMap<string, readonly string[]> | undefined,
): Bases {
  const texts = evidence.committed.get(base);
  const names = new Map(
    [...(evidence.blobs.get(base) ?? [])].map(([file, blob]) => {
      const text = texts?.get(file);
      const rows = cut.get(file);
      return [file, { blob, digest: rows?.blob === blob ? rows.digest : undefined, ...(text === undefined ? {} : { own: digestString(text) }) }] as const;
    }),
  );
  return { names, evidence: { ...evidence, ranOther } };
}

/** Why a test file's runs ran over different texts of `file` leave its cases' text not known. */
function apart(file: string): string {
  return `its cases ran in runs over different texts of ${file}, and the runs record does not say which case ran in which`;
}
