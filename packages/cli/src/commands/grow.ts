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
 * declared, and `valuesRead` says what each function's cases handed it:
 * those `--function` names, or with no change named every one. This file reads the arguments and calls them, and `grow --closes`
 * reads the area through `readArea`, as `grow` says it. Nothing runs.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { listStories, readRoute } from '@variance-authority/sense/story';
import { areaOf, framesOf, keptStrength, readScope, regionEffects, scopeAnswer, valuesRead, type FunctionValues, type GrowArea, type GrowAreaOf, type GrowAsk, type ScopeAnswer } from '@variance-authority/sense/test-selection';
import { OperatorError } from '../exit.js';
import type { ParsedGrow } from '../grow-args.js';
import { citedTests, growReadings, packagesOf, scopeRecords, type GrowReadings, type GrowTest } from './grow-readings.js';
import { growRefusal } from './grow-text.js';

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
  /** Whether `values` holds every function of the area, as no change was named. */
  readonly every?: true;
}

/** `grow` under a folder or a test: its functions, longest first, and what was not read; the answer is said by them alone. */
export interface ScopedGrow {
  readonly read: readonly string[];
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
  /** `under` the folders asked, or `enteredBy` the test file or `<file>:<name>` case asked. */
  readonly scope: ScopeAnswer & ({ readonly under: readonly string[] } | { readonly enteredBy: string });
}

/** The area as every record the question names reads it, what `areaOf` was asked, and what it says. */
export interface AreaRead extends GrowReadings {
  readonly ask: GrowAsk;
  readonly said: GrowArea;
  /** Every region `said` holds, by id, folded parts apart, and the rows they were joined from: what `--closes` reads the change's standing from, and `valuesRead` each function's cases. */
  readonly now: GrowAreaOf;
  /** The record each asked file's rows are said in: the text its functions are read in. */
  readonly cuts: ReadonlyMap<string, RecordOfRows | undefined>;
}

/** Every suite's reading of the area, and what `areaOf` says of it, refused as `grow` refuses it. */
export async function readArea(request: ParsedGrow): Promise<AreaRead> {
  const read = await growReadings(request);
  const { area, readings, records, refused } = read;
  // A file's rows are said in the reading that frames it, so what its functions do is read in the text that reading was cut from.
  const frames = framesOf(readings);
  const cuts = new Map(area.map((file): [string, RecordOfRows | undefined] => {
    const framing = frames.get(file);
    if (framing === undefined) return [file, undefined];
    const { cut } = readings[framing]!;
    const { snapshot } = records[framing]!;
    return [file, { ...(cut === undefined ? {} : { cut }), ...(snapshot === undefined ? {} : { snapshot }) }];
  }));
  const ask: GrowAsk = {
    packages: packagesOf(request.root, readings), functions: request.functions, limit: request.limit, unread: refused.map((one) => one.suite), effects: regionEffects(request.root, cuts),
  };
  const now = areaOf(readings, ask);
  const said = now.area;
  const refusal = growRefusal(said, area, readings, records);
  if (refusal !== undefined) throw refusal;
  return { ...read, ask, said, now, cuts };
}

/** Read the area from every record the question names, and say what each region licenses. */
export async function grow(request: ParsedGrow): Promise<Grow | ScopedGrow> {
  if (request.scopes.length > 0 || request.enteredBy !== undefined) return scopeGrow(request);
  const { read, refused, said, now, cuts } = await readArea(request);
  const { unnamed: _, tests, ...rest } = said;
  // A function named reads it, and an area alone every function of it; a change alone reads no values.
  const values = now.changed && request.functions.length === 0 ? undefined : valuesRead(request.root, now, cuts, request.limit, {
    entries: listStories(request.root),
    // An area reads only what each place said: a whole route per story costs minutes over thousands of functions.
    route: (path) => readRoute(request.root, path, now.changed ? {} : { said: true }),
  });
  return { read, ...rest, tests: citedTests(request.root, tests), refused, ...(values === undefined ? {} : { values }), ...(now.changed ? {} : { every: true as const }) };
}

/**
 * A folder's functions, or those a test's cases entered: `readScope` walks every record where it lies and returns the
 * rows shown and the counts, and only the files of those rows are read as an area, for each row's reach, values and
 * strength.
 */
async function scopeGrow(request: ParsedGrow): Promise<ScopedGrow> {
  const { records, read, refused } = await scopeRecords(request);
  const strength = await keptStrength(request.root);
  const stories = listStories(request.root);
  const listed = await readScope({
    records: [...records],
    scopes: [...request.scopes],
    ...(request.enteredBy === undefined ? {} : { testFile: request.enteredBy.file, ...(request.enteredBy.name === undefined ? {} : { testName: request.enteredBy.name }) }),
    rows: request.rows!,
    limit: request.limit,
    // bound: one row per story kept in the checkout, as `listStories` already lists them.
    storied: stories.map((entry) => `${entry.file}\0${entry.name}`),
    // bound: the files a kept `proves` verdict judged, one store per ask of `proves`.
    judged: [...strength.keys()],
  });
  // A name chooses the case that holds it, as `ask grep --test --name` does: the answer names the case it chose.
  const chose = 'unread' in listed ? undefined : (listed.chose ?? request.enteredBy?.name);
  const asked = request.enteredBy === undefined ? undefined : `${request.enteredBy.file}${chose === undefined ? '' : `:${chose}`}`;
  if ('unread' in listed) throw new OperatorError(`\`${asked ?? request.scopes.join('`, `')}\` was not read: ${listed.unread}.`);
  if (listed.unchosen != null) throw new OperatorError(`${listed.unchosen} Read: ${read.join(', ')}.`);
  const [empty] = listed.empty;
  if (empty !== undefined) {
    throw new OperatorError(`\`${empty}\` is a folder that holds no recorded source file: no run of ${read.join(', ')} loaded a file under it. Ask with a folder that holds source a suite ran.`);
  }
  const files = [...new Set(listed.rows.map((row) => row.file))].sort(codeUnitOrder);
  const area = files.length === 0 ? undefined : await readArea({ ...request, scopes: [], files });
  const values = area === undefined ? [] : valuesRead(request.root, area.now, area.cuts, request.limit, {
    entries: stories,
    route: (path) => readRoute(request.root, path, { said: true }),
  });
  const scope = { ...(asked === undefined ? { under: request.scopes } : { enteredBy: asked }), ...scopeAnswer(listed, area?.now, values, strength) };
  return { read, refused, scope };
}
