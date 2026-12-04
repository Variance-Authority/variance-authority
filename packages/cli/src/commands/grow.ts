// compass: variance-authority.reach
/**
 * `variance grow`: before a change, which code in an area its own package's
 * tests run, and which code nothing in its package guards.
 *
 * Every region of the asked files is read from each suite's record by
 * `coveringChange`, the reading `covering --since` makes, over whole files in
 * place of a diff. A region an own test runs is one to read: the record says
 * that test ran it, never that it checks what the region does, so that stays
 * the reader's judgement. Every other region is unguarded, and keeps the word
 * the record has for it: run only by other packages' tests, run only while its
 * module loaded, not known, or run by nothing. Each unguarded region names the
 * test it licenses: a red one where the change touches it, a pin where it
 * shares a case with what the change touches. Nothing runs.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { digestString } from '@variance-authority/core/format';
import { caseBody } from '@variance-authority/sense';
import {
  coveringChange,
  declaredSuites,
  reachOf,
  recordedCommit,
  regionRecord,
  SUITE_KINDS,
  type CoveringChange,
  type CoveringRegion,
  type ExecutionTest,
  type LineRange,
  type Reach,
} from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { inPackage, packageName, packageOf } from '../package-home.js';
import { readIndex } from './covering-ask.js';
import { changeSince, listedChange, nothingChanged, type ListedChange } from './covering-since.js';
import { DEEP_TESTS, storyCommand } from './evidence-gap.js';
import { recordedExecutionFile } from './execution-input.js';
import { graphOnce } from './gap-selection.js';
import { recordedOrMainline } from './suite-base.js';
import { asOperator, nothingRecorded } from './suite-record.js';

/** What the record says of a region, for the reader deciding which test to write. */
export type GrowKind = 'to-read' | 'foreign-only' | 'loaded-only' | 'unknown' | 'unreached';
/** Where a region stands to the change: in it, sharing a case with it, or only in the asked files. */
export type GrowRole = 'touched' | 'neighbour' | 'area';
/** The test an unguarded region licenses: `red` fails before the change, `pin` passes now and keeps what it does. */
export type GrowMove = 'red' | 'pin' | 'none';

/** An own test of a region to read, with the command that prints what it ran. */
export interface GrowTest {
  /** `t1`, `t2`, ...: what a region's `tests` cite. */
  readonly ref: string;
  readonly file: string;
  readonly name: string;
  /** The line of the `it` that declares it, absent when the test file declares no body for it. */
  readonly line?: number;
  readonly story: string;
}

export interface GrowRegion {
  /** For an unguarded region: its file, name, code kind and ordinal among same-named regions, hashed, so it survives a change of kind. */
  readonly id?: string;
  readonly kind: GrowKind;
  /** For an unguarded region the record has more than one word for: `loaded`, `overwritten`, `hole`, `unknown`. */
  readonly reach?: Reach;
  readonly file: string;
  readonly name: string;
  /** `function`, `branch` or another kind of code region, as the record names it. */
  readonly region: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly package: string;
  readonly role: GrowRole;
  readonly move?: GrowMove;
  /** The cases of other packages that ran it, and their test files. */
  readonly foreign: { readonly files: number; readonly cases: number };
  /** The regions inside it that open no declaration — branches, continuations, loops, cases, handlers, resumes, callbacks — folded into it. */
  readonly branches: number;
  /** For a region to read: the refs of up to `--limit` of its own tests, in {@link Grow.tests}. */
  readonly tests?: readonly string[];
}

export interface Grow {
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  readonly unguarded: readonly GrowRegion[];
  readonly toRead: readonly GrowRegion[];
  /** Every test a region to read cites, once, in the order the regions first cite them. */
  readonly tests: readonly GrowTest[];
  /** Asked files no record read holds: nothing is known of them, which is not the same as nothing running them. */
  readonly unrecorded: readonly string[];
  /** Suites whose records could not be read, and why. */
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

const WHOLE: readonly LineRange[] = [{ start: 1, end: Number.MAX_SAFE_INTEGER }];
/** Across suites, a region takes the reach of the record that saw most of it. */
const REACH_ORDER: readonly Reach[] = ['entered', 'loaded', 'overwritten', 'hole', 'unknown', 'unwalked'];

interface Joined {
  readonly file: string;
  readonly region: CoveringRegion;
  reach: Reach;
  readonly tests: Map<string, ExecutionTest>;
  touched: boolean;
}

/** Read the area from every record the question names, and say what each region licenses. */
export async function grow(request: ParsedGrow): Promise<Grow> {
  const listed = request.since === undefined ? undefined : await listedChange(request.since, request.root);
  if (listed !== undefined && listed.lines.size === 0) throw nothingChanged(request.since!);
  const area = request.files.length > 0 ? request.files : [...listed!.lines.keys()].sort(codeUnitOrder);
  const joined = new Map<string, Joined>();
  const recorded = new Set<string>();
  const declaring = new Set<string>();
  const read: string[] = [];
  const refused: { suite: string; reason: string }[] = [];
  const graph = graphOnce(request.root);
  const suites = suitesOf(request);
  for (const suite of suites) {
    let changes: readonly CoveringChange[];
    let touched: ReadonlyMap<string, readonly LineRange[]> | undefined;
    try {
      ({ changes, touched } = await readSuite(request, suite, area, listed, graph));
    } catch (error) {
      if (!(error instanceof OperatorError) || suites.length === 1) throw error;
      refused.push({ suite: suite ?? 'execution', reason: error.message });
      continue;
    }
    read.push(suite ?? 'execution');
    for (const change of changes) {
      if (change.cases.length > 0) declaring.add(change.file);
      if (change.recorded) recorded.add(change.file);
      joinRegions(joined, change, touched?.get(change.file));
    }
  }
  if (read.length === 0) throw nothingRecorded(request.root, refused.map((one) => one.suite));
  return {
    read,
    ...classify(request, [...joined.values()], listed !== undefined),
    unrecorded: area.filter((file) => !recorded.has(file) && !declaring.has(file)),
    refused,
  };
}

/** The suites to read: the one named, or every declared one, unit first; `undefined` is the one record a repository without suites has. */
function suitesOf(request: ParsedGrow): readonly (string | undefined)[] {
  if (request.execution !== undefined || request.suite !== undefined) return [request.suite];
  const declared = asOperator(() => declaredSuites(request.root));
  if (declared === undefined) return [undefined];
  return [...declared].sort((a, b) => SUITE_KINDS.indexOf(a.kind) - SUITE_KINDS.indexOf(b.kind) || codeUnitOrder(a.name, b.name)).map((one) => one.name);
}

/** One suite's regions over the whole area, and the lines the diff changed in its record's numbers. */
async function readSuite(request: ParsedGrow, suite: string | undefined, area: readonly string[], listed: ListedChange | undefined, graph: ReturnType<typeof graphOnce>) {
  let from = request.execution;
  let snapshot = from;
  if (from === undefined) {
    const found = await recordedOrMainline({ root: request.root, ...(suite === undefined ? {} : { suite }) });
    from = await recordedExecutionFile(request.root, suite, found.at);
    snapshot = found.at;
  }
  const { index } = await readIndex(from, new Map(area.map((file) => [file, []])));
  const changes = coveringChange(index, new Map(area.map((file) => [file, WHOLE])), { relations: await graph() });
  const touched = listed === undefined ? undefined : await changeSince(listed, request.since!, request.root, await recordedCommit(snapshot!));
  return { changes, touched };
}

/** Each region keyed by file, code kind, name and its ordinal among them, so every suite's reading of it lands on one row. */
function joinRegions(joined: Map<string, Joined>, change: CoveringChange, changed: readonly LineRange[] | undefined): void {
  const seen = new Map<string, number>();
  for (const region of [...change.regions].sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine)) {
    const named = `${change.file}\0${region.kind}\0${region.name}`;
    const ordinal = seen.get(named) ?? 0;
    seen.set(named, ordinal + 1);
    const key = `${named}\0${ordinal}`;
    const reach = reachOf(regionRecord(region));
    const row = joined.get(key) ?? { file: change.file, region, reach, tests: new Map(), touched: false };
    if (REACH_ORDER.indexOf(reach) < REACH_ORDER.indexOf(row.reach)) row.reach = reach;
    for (const test of region.tests) if (test.loaded !== true) row.tests.set(`${test.file}\0${test.name}`, test);
    if (changed?.some((range) => region.startLine <= range.end && range.start <= region.endLine) === true) row.touched = true;
    joined.set(key, row);
  }
}

function kindOf(row: Joined, own: (test: string) => boolean): GrowKind {
  if (row.reach === 'entered') return [...row.tests.values()].some((test) => own(test.file)) ? 'to-read' : 'foreign-only';
  if (row.reach === 'loaded') return 'loaded-only';
  return row.reach === 'unwalked' ? 'unreached' : 'unknown';
}

/** A row before its tests are cited: whether it is in a touched package, and the own tests it will cite. */
type Said = GrowRegion & { readonly home: boolean; readonly owned?: readonly ExecutionTest[] };

/**
 * A module or a named function opens a declaration. Every other kind of region,
 * and a callback passed as an argument (the record names it `<callee>.arg<n>`),
 * is a part of the one around it.
 */
const declares = (region: CoveringRegion): boolean =>
  region.kind === 'module' || (region.kind === 'function' && !/\.arg\d+$/u.test(region.name.split('/').at(-1) ?? ''));
const inside = (part: CoveringRegion, scope: CoveringRegion): boolean => scope.startLine <= part.startLine && part.endLine <= scope.endLine;

/** Fold each part into the declaration around it when the record says the same of both, then give each row its role, move and rank. */
function classify(request: ParsedGrow, rows: readonly Joined[], bySince: boolean): Pick<Grow, 'unguarded' | 'toRead' | 'tests'> {
  const owns = new Map<string, (test: string) => boolean>();
  const ownOf = (file: string) => owns.get(file) ?? owns.set(file, inPackage(request.root, packageOf(request.root, file))).get(file)!;
  const kinds = new Map(rows.map((row) => [row, kindOf(row, ownOf(row.file))]));
  const declarations = rows.filter((row) => declares(row.region));
  const scopes = new Map(rows.filter((row) => !declares(row.region)).map((row) => [row, declarations
    .filter((scope) => scope.file === row.file && inside(row.region, scope.region))
    .sort((a, b) => (a.region.endLine - a.region.startLine) - (b.region.endLine - b.region.startLine))[0]]));
  const scopeOf = (row: Joined) => scopes.get(row);
  const kept = rows.filter((row) => {
    if (declares(row.region)) return true;
    const scope = scopeOf(row);
    return scope === undefined || kinds.get(scope) !== kinds.get(row);
  });
  const asked = request.functions;
  const touched = new Set(kept.filter((row) => (
    bySince ? row.touched || rows.some((inner) => inner.touched && scopeOf(inner) === row)
      : asked.length === 0 || asked.some((name) => row.region.name === name || row.region.name.startsWith(`${name}/`))
  )));
  for (const name of asked) {
    if (kept.some((row) => row.region.name === name || row.region.name.startsWith(`${name}/`))) continue;
    throw new OperatorError(`\`--function ${name}\` names no region the record holds in ${request.files.map((file) => `\`${file}\``).join(', ')}.`);
  }
  const cases = new Set([...touched].flatMap((row) => [...row.tests.keys()]));
  const homes = new Set([...touched].map((row) => packageOf(request.root, row.file)));
  const said = kept.map((row): Said => {
    const kind = kinds.get(row)!;
    const role: GrowRole = touched.has(row) ? 'touched' : [...row.tests.keys()].some((test) => cases.has(test)) ? 'neighbour' : 'area';
    const tests = [...row.tests.values()];
    const own = ownOf(row.file);
    const foreign = tests.filter((test) => !own(test.file));
    const home = packageOf(request.root, row.file);
    const branches = rows.filter((inner) => scopeOf(inner) === row).length;
    const base = {
      kind, file: row.file, name: row.region.name, region: row.region.kind, startLine: row.region.startLine, endLine: row.region.endLine,
      package: home === undefined ? '.' : packageName(request.root, home), role,
      foreign: { files: new Set(foreign.map((test) => test.file)).size, cases: foreign.length }, branches,
    };
    if (kind === 'to-read') return { ...base, home: false, owned: firstOwn(request, tests.filter((test) => own(test.file))) };
    return {
      id: idOf(row, rows), ...base, ...(kind === 'unknown' || kind === 'loaded-only' ? { reach: row.reach } : {}),
      move: role === 'touched' ? 'red' : role === 'neighbour' ? 'pin' : 'none', home: homes.has(home),
    };
  });
  const roles: readonly GrowRole[] = ['touched', 'neighbour', 'area'];
  const refs = new Map<string, GrowTest>();
  const cite = (test: ExecutionTest): string => {
    const key = `${test.file}\0${test.name}`;
    const known = refs.get(key);
    if (known !== undefined) return known.ref;
    const body = caseBody(request.root, test.file, test.name);
    const ref = `t${refs.size + 1}`;
    refs.set(key, { ref, file: test.file, name: test.name, ...(body === null ? {} : { line: body.line }), story: storyCommand(test) });
    return ref;
  };
  const strip = ({ home: _, owned, ...region }: Said): GrowRegion =>
    owned === undefined ? region : { ...region, tests: owned.map(cite) };
  const unguarded = said.filter((row) => row.kind !== 'to-read').sort((a, b) =>
    Number(b.home) - Number(a.home) || b.foreign.files - a.foreign.files || b.foreign.cases - a.foreign.cases
    || b.branches - a.branches || codeUnitOrder(a.file, b.file) || a.startLine - b.startLine).map(strip);
  const toRead = said.filter((row) => row.kind === 'to-read').sort((a, b) =>
    roles.indexOf(a.role) - roles.indexOf(b.role) || codeUnitOrder(a.file, b.file) || a.startLine - b.startLine).map(strip);
  return { unguarded, toRead, tests: [...refs.values()] };
}

/** The id an unguarded region keeps while its kind changes: its file, name, code kind and ordinal among same-named regions. */
function idOf(row: Joined, rows: readonly Joined[]): string {
  const same = rows.filter((other) => other.file === row.file && other.region.kind === row.region.kind && other.region.name === row.region.name);
  return digestString(`${row.file}\0${row.region.name}\0${row.region.kind}\0${same.indexOf(row)}`).replace(/^[^:]*:/u, '').slice(0, 10);
}

/** The first `--limit` own tests by file and name. */
function firstOwn(request: ParsedGrow, tests: readonly ExecutionTest[]): readonly ExecutionTest[] {
  return [...tests].sort((a, b) => codeUnitOrder(a.file, b.file) || codeUnitOrder(a.name, b.name)).slice(0, request.limit ?? DEEP_TESTS);
}
