// compass: variance-authority.reach
/**
 * `variance grow`: before a change, which code in an area its own package's
 * tests run, and which code nothing in its package guards.
 *
 * `growReadings` reads every suite's record over the whole of each asked file,
 * through the record reading `covering` shares (`covering-read.ts`);
 * `regionEffects` reads what each asked file's functions do that no test sees,
 * in the text the reading that frames the file was cut from, as its record's
 * snapshot proves it,
 * `areaOf` decides what each region licenses, `growRefusal` whether the
 * area licenses nothing, `citedTests` says where each cited test is
 * declared, and `readGrowValues` says what each function's cases handed it:
 * those `--function` names, or with no change named every one. This file reads the arguments and calls them, and `grow --closes`
 * reads the area through `readArea`, as `grow` says it. Nothing runs.
 */

import { readHanded, listStories } from '@variance-authority/sense/story';
import {
  areaOf,
  framesOf,
  leftOutIn,
  type LeftOutLines,
  regionEffects,
  scopeAnswer,
  scopePlan,
  type GrowArea,
  type GrowAreaOf,
  type GrowAsk,
  type ScopeAnswer,
} from '@variance-authority/sense/grow-area';
import { keptStrength, type KeptBreak } from '@variance-authority/sense/protection';
import { readGrowValues, type FunctionValues } from '@variance-authority/sense/grow';
import { readScope } from '@variance-authority/sense/selection';
import { growPolicy } from '../config-grow.js';
import { OperatorError } from '../exit.js';
import { SCOPE_ROWS, type ParsedGrow } from '../grow-args.js';
import { snapshotHops } from '../snapshot-hops.js';
import { citedTests, growReadings, packagesOf, scopeRecords, type GrowReadings, type GrowTest } from './grow-readings.js';
import { growRefusal } from './grow-text.js';
import { scopeLeftOut } from './left-out.js';

function growStories(root: string, listed?: ReturnType<typeof listStories>) {
  return {
    entries: () => listed ?? listStories(root),
    handed: (path: string, said: boolean) => readHanded(root, path, said),
  };
}

/** The record a file's rows are said in, as `regionEffects` takes it. */
type RecordOfRows = NonNullable<Parameters<typeof regionEffects>[1] extends ReadonlyMap<string, infer Record> ? Record : never>;

export interface Grow extends Omit<GrowArea, 'tests' | 'unnamed'> {
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  readonly tests: readonly GrowTest[];
  /** Suites whose records could not be read, and why. */
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
  /** Under `--function`, each function named, and with no change named, each function of the area in file and line order: with what its cases' stories say it was handed and what none handed that a guard tells apart. */
  readonly values?: readonly FunctionValues[];
  /** Each asked file with a comment that leaves lines out of the recording, or asks to and was not followed, in the recorded text. */
  readonly leftOut?: readonly (LeftOutLines & { readonly file: string })[];
  /** Whether `values` holds every function of the area, as no change was named. */
  readonly every?: true;
}

/** `grow` under a folder or a test: its functions, longest first, and what was not read; the answer is said by them alone. */
export interface ScopedGrow {
  /** The checkout whose recorded verdicts the follow-up commands ask. */
  readonly root: string;
  readonly read: readonly string[];
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
  /** `under` the folders asked, or `enteredBy` the test file or `<file>:<name>` case asked. */
  readonly scope: ScopeAnswer & ({ readonly under: readonly string[] } | { readonly enteredBy: string });
}

/** The area as every record the question names reads it, what `areaOf` was asked, and what it says. */
export interface AreaRead extends GrowReadings {
  readonly ask: GrowAsk;
  readonly said: GrowArea;
  /** Every region `said` holds, by id, folded parts apart, and the rows they were joined from: what `--closes` reads the change's standing from, and `readGrowValues` each function's cases. */
  readonly now: GrowAreaOf;
  /** The record that frames each file whose source detail is read. */
  readonly cuts: ReadonlyMap<string, RecordOfRows | undefined>;
  /** What a comment leaves out of each file whose source detail is read. */
  readonly leftOut: NonNullable<Grow['leftOut']>;
}

/** Join the area's suite readings, and read source detail for `detailFiles` if the caller asks for a subset. */
export async function readArea(request: ParsedGrow, detailFiles?: ReadonlySet<string>): Promise<AreaRead> {
  const read = await growReadings(request);
  const { area, readings, records, refused } = read;
  // A file's rows are said in the reading that frames it, so what its functions do is read in the text that reading was cut from.
  const frames = framesOf(readings);
  const detailed = detailFiles === undefined ? area : area.filter((file) => detailFiles.has(file));
  const cuts = new Map(detailed.map((file): [string, RecordOfRows | undefined] => {
    const framing = frames.get(file);
    if (framing === undefined) return [file, undefined];
    const { cut } = readings[framing]!;
    const { snapshot } = records[framing]!;
    return [file, { ...(cut === undefined ? {} : { cut }), ...(snapshot === undefined ? {} : { snapshot }) }];
  }));
  const leftOut = leftOutIn(request.root, cuts);
  const ask: GrowAsk = {
    packages: packagesOf(request.root, readings), functions: request.functions, limit: request.limit, unread: refused.map((one) => one.suite), effects: regionEffects(request.root, cuts), leftOut,
  };
  const now = areaOf(readings, ask);
  const said = now.area;
  const refusal = growRefusal(said, area, readings, records);
  if (refusal !== undefined) throw refusal;
  return { ...read, ask, said, now, cuts, leftOut };
}

/** Read the area from every record the question names, and say what each region licenses. */
export async function grow(request: ParsedGrow): Promise<Grow | ScopedGrow> {
  if (request.scopes.length > 0 || request.enteredBy !== undefined) return scopeGrow(request);
  const area = await readArea(request);
  const { read, refused, said, now, leftOut } = area;
  const { unnamed: _, tests, ...rest } = said;
  const values = await readGrowValues(request, area, growStories(request.root), {
    readings: area.readings,
    records: area.records,
    refused,
    snapshotHops: async (snapshot, point) => snapshotHops(snapshot, point, await area.graph()),
  });
  return { read, ...rest, ...(leftOut.length === 0 ? {} : { leftOut }), tests: citedTests(request.root, tests), refused, ...(values === undefined ? {} : { values }), ...(now.changed ? {} : { every: true as const }) };
}

/**
 * A folder's functions, or those a test's cases entered. The reader returns the visible rows and counts, plus the
 * identities of off-page test steps with judged breaks. Values read only the files of the visible rows.
 */
async function scopeGrow(request: ParsedGrow): Promise<ScopedGrow> {
  const { records, read, refused } = await scopeRecords(request);
  const breaks: KeptBreak[] = [];
  const strength = await keptStrength(request.root, (one) => breaks.push(one));
  const stories = listStories(request.root);
  const listed = await readScope({
    records: [...records],
    scopes: [...request.scopes],
    ...(request.enteredBy === undefined ? {} : { testFile: request.enteredBy.file, ...(request.enteredBy.name === undefined ? {} : { testName: request.enteredBy.name }) }),
    rows: SCOPE_ROWS,
    limit: request.limit,
    // bound: one row per story kept in the checkout, as `listStories` already lists them.
    storied: stories.map((entry) => `${entry.file}\0${entry.name}`),
    // bound: the files a kept `proves` verdict judged, one store per ask of `proves`.
    judged: [...strength.keys()],
    ...(request.target === undefined ? {} : { target: request.target }),
    policy: growPolicy(request.root),
    leftOut: await scopeLeftOut(request.root, request.scopes, records),
  });
  const plan = scopePlan(request.scopes, read, listed, request.enteredBy);
  if ('refusal' in plan) throw new OperatorError(plan.refusal);
  const shown = new Set(plan.listed.rows.map(({ file }) => file));
  const area = plan.files.length === 0 ? undefined : await readArea({ ...request, scopes: [], files: plan.files }, shown);
  const values = area === undefined ? [] : await readGrowValues(request, area, growStories(request.root, stories)) ?? [];
  const scope = { ...(plan.asked === undefined ? { under: request.scopes } : { enteredBy: plan.asked }), ...scopeAnswer(plan.listed, area?.now, values, strength, {
    breaks,
    readings: area?.readings ?? [],
    unread: refused.length > 0 || (area?.refused.length ?? 0) > 0,
    limit: request.limit,
  }) };
  return { root: request.root, read, refused, scope };
}
