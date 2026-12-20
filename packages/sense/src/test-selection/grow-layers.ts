// compass: variance-authority.reach
/** What each declared suite kind can establish about one exact kept break. */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { noticedBy } from '../janus/extreme-policy.js';
import type { KeptBreak } from '../janus/kept.js';
import { regionKey } from './region-key.js';
import type { NativeScopeStep } from '../native-scope.js';
import type { GrowJoined, GrowReading } from './grow-area.js';
import { framesOf } from './grow-rows.js';
import type { SuiteKind } from './suites.js';

interface Case {
  readonly file: string;
  readonly name: string;
  readonly id: string;
  readonly suite?: string;
}

interface LayerCandidates {
  readonly kind?: SuiteKind;
  readonly tests: Map<string, Case>;
  readonly possible?: readonly MissingCase[];
  uncertain: boolean;
}

interface MissingCase extends Case {
  readonly duplicateName?: true;
  readonly conflicting?: true;
  readonly conditionUnknown?: true;
  /** A case in the same suite and file took the branch. */
  readonly conditionReplay?: true;
  /** Which `proves` query can ask about this case. */
  readonly replay?: { readonly scope: 'case'; readonly name: string } | { readonly scope: 'file' };
}

export interface BreakLayer {
  readonly kind?: SuiteKind;
  readonly reachingFiles: number;
  /** Absent when none of this layer's candidates was judged. */
  readonly noticingFiles?: number;
  readonly complete: boolean;
  readonly proven: readonly Case[];
  readonly moreProven: number;
  /** Follow-up cases, absent for flexible or excluded functions. */
  readonly missing?: readonly MissingCase[];
  readonly moreMissing?: number;
}

export interface ScopeBreak {
  readonly operator: string;
  readonly change?: KeptBreak['change'];
  readonly lines: readonly [number, number];
  readonly region: string;
  readonly state: 'held' | 'redundant' | 'gap' | 'unknown';
  readonly differentCuts?: true;
  readonly layers: readonly BreakLayer[];
}

export interface ScopeLayers {
  readonly breaks: readonly KeptBreak[];
  readonly readings: readonly GrowReading[];
  readonly unread: boolean;
  readonly limit: number;
}

const caseKey = ({ suite, file, name, id }: Case): string => JSON.stringify([suite, file, name, id]);
const caseNameKey = ({ file, name }: Pick<Case, 'file' | 'name'>): string => JSON.stringify([file, name]);

/** Repeated display names within one reading, including cases outside the region. */
function duplicateNames(readings: readonly GrowReading[]): ReadonlySet<string> {
  const repeated = new Set<string>();
  for (const { tests } of readings) {
    const seen = new Set<string>();
    for (const test of tests ?? []) {
      const key = caseNameKey(test);
      if (seen.has(key)) repeated.add(key);
      seen.add(key);
    }
  }
  return repeated;
}

/** Use each suite's own reach, before the area folds the same case across suites. */
function layerCandidates(row: Pick<GrowJoined, 'records' | 'readings'>, readings: readonly GrowReading[]): LayerCandidates[] {
  const layers = new Map<SuiteKind | undefined, LayerCandidates>();
  for (const [at, record] of row.records.entries()) {
    const { suite, suiteKind } = readings[row.readings[at]!]!;
    const declared = suiteKind === undefined ? undefined : suite;
    if (record.tests.length === 0 && !record.loaded && (record.stopped?.length ?? 0) === 0 && (record.overwritten?.length ?? 0) === 0 && record.leftOut !== true) continue;
    const layer = layers.get(suiteKind) ?? { ...(suiteKind === undefined ? {} : { kind: suiteKind }), tests: new Map<string, Case>(), uncertain: false };
    for (const { id, file, name, loaded } of record.tests) {
      if (loaded === true) continue;
      const test = { id, file, name, ...(declared === undefined ? {} : { suite: declared }) };
      layer.tests.set(caseKey(test), test);
    }
    layer.uncertain ||= record.loaded === true || (record.stopped?.length ?? 0) > 0 || (record.overwritten?.length ?? 0) > 0 || record.leftOut === true;
    layers.set(suiteKind, layer);
  }
  return [...layers.values()];
}

type Verdicts = ReadonlySet<NonNullable<KeptBreak['verdict']>>;

function findJudgments(breaks: readonly KeptBreak[]): ReadonlyMap<string, Verdicts> {
  const judgments = new Map<string, Set<NonNullable<KeptBreak['verdict']>>>();
  for (const one of breaks) {
    if (one.test === undefined || one.verdict === undefined) continue;
    const key = caseKey(one.test);
    const held = judgments.get(key) ?? new Set();
    held.add(one.verdict);
    judgments.set(key, held);
  }
  return judgments;
}

const fileSet = (cases: readonly Pick<Case, 'file'>[]): Set<string> => new Set(cases.map(({ file }) => file));
const stoppedUnder = (verdicts: Verdicts): boolean => [...verdicts].some(noticedBy);
const NO_VERDICTS: Verdicts = new Set();

function layerAnswer(layer: LayerCandidates, judgments: ReadonlyMap<string, Verdicts>, fine: boolean, limit: number, repeated: ReadonlySet<string>): { readonly detail: BreakLayer; readonly uncontestedStop: boolean } {
  const proofs: Case[] = [];
  const missing: MissingCase[] = [...(layer.possible ?? [])];
  const noticed: Case[] = [];
  const cases = [...layer.tests.values()];
  let observed = false;
  let uncontestedStop = false;
  for (const test of cases) {
    const verdicts = judgments.get(caseKey(test)) ?? NO_VERDICTS;
    const stopped = stoppedUnder(verdicts);
    const reached = stopped || verdicts.has('survived');
    if (stopped) noticed.push(test);
    observed ||= reached;
    uncontestedStop ||= stopped && verdicts.size === 1;
    if (!reached || verdicts.size !== 1) {
      missing.push({ ...test, ...(verdicts.size > 1 ? { conflicting: true } : {}) });
    } else if (fine && verdicts.has('proven')) {
      proofs.push(test);
    }
  }
  missing.sort((left, right) => codeUnitOrder(left.file, right.file) || codeUnitOrder(left.name, right.name) || codeUnitOrder(left.suite ?? '', right.suite ?? '') || codeUnitOrder(left.id, right.id));
  const detail: BreakLayer = {
    ...(layer.kind === undefined ? {} : { kind: layer.kind }),
    reachingFiles: fileSet(cases).size,
    ...(observed ? { noticingFiles: fileSet(noticed).size } : {}),
    complete: !layer.uncertain && missing.length === 0 && observed,
    proven: proofs.slice(0, limit),
    moreProven: Math.max(0, proofs.length - limit),
    missing: missing.slice(0, limit).map((test): MissingCase => {
      if (repeated.has(caseNameKey(test))) return { ...test, duplicateName: true };
      if (test.conditionUnknown) return test.conditionReplay ? { ...test, replay: { scope: 'file' } } : test;
      return { ...test, replay: { scope: 'case', name: test.name } };
    }),
    moreMissing: Math.max(0, missing.length - limit),
  };
  return { detail, uncontestedStop };
}

/** A declared layer held a current proof, including one omitted by the display limit. */
export function layerProves(layer: BreakLayer): boolean {
  return layer.kind !== undefined && (layer.proven.length > 0 || layer.moreProven > 0);
}

function stateOf(layers: readonly BreakLayer[], unread: boolean): ScopeBreak['state'] {
  const proven = layers.filter(layerProves).length;
  if (proven > 1) return 'redundant';
  if (unread || layers.length === 0 || layers.some((layer) => layer.kind === undefined || (!layer.complete && !layerProves(layer)))) return 'unknown';
  if (proven === 1) return layers.length > 1 ? 'held' : 'unknown';
  return 'gap';
}

interface ScopeBreakReading {
  readonly byStep: ReadonlyMap<NativeScopeStep, readonly ScopeBreak[]>;
  readonly framed: ReadonlyMap<NativeScopeStep, readonly ScopeBreak[]>;
  readonly reachOnly: ReadonlySet<ScopeBreak>;
  readonly unplaced: ReadonlySet<NativeScopeStep>;
  readonly entry: (step: NativeScopeStep) => GrowJoined | undefined;
}

/** Read each exact kept break against the record, keeping the identity of the function that owns it. */
export function scopeBreaks(evidence: ScopeLayers, rows: ReadonlyMap<string, GrowJoined>, functions: readonly NativeScopeStep[]): ScopeBreakReading {
  const owners = new Map<string, NativeScopeStep[]>();
  for (const fn of functions) {
    const key = `${fn.file}\0${fn.name}`;
    const same = owners.get(key) ?? [];
    same.push(fn);
    owners.set(key, same);
  }
  const recorded = new Map<string, GrowJoined[]>();
  for (const row of rows.values()) {
    const { file, region: { kind, name, address } } = row;
    const path = address!.split('\0')[1]!;
    const key = scopeBreakKey(file, regionKey({ kind, name, path, source: true }));
    const matching = recorded.get(key) ?? [];
    matching.push(row);
    recorded.set(key, matching);
  }
  const groups = new Map<string, KeptBreak[]>();
  for (const one of evidence.breaks) {
    const held = groups.get(one.key) ?? [];
    held.push(one);
    groups.set(one.key, held);
  }
  const readingsByFile = new Map<string, Set<number>>();
  for (const [at, { changes }] of evidence.readings.entries()) {
    for (const { file, recorded: visited, absentAt } of changes) {
      if (!visited && absentAt === undefined) continue;
      const indexes = readingsByFile.get(file) ?? new Set<number>();
      indexes.add(at);
      readingsByFile.set(file, indexes);
    }
  }
  const candidates = new Map<string, { readonly layers: LayerCandidates[]; readonly unread: boolean }>();
  const candidatesFor = (id: string, row: GrowJoined) => {
    const known = candidates.get(id);
    if (known !== undefined) return known;
    const measured = new Set(row.readings);
    const unread = evidence.unread || [...(readingsByFile.get(row.file) ?? [])].some((at) => !measured.has(at));
    const facts = { layers: layerCandidates(row, evidence.readings), unread };
    candidates.set(id, facts);
    return facts;
  };
  const byStep = new Map<NativeScopeStep, ScopeBreak[]>();
  const framed = new Map<NativeScopeStep, ScopeBreak[]>();
  const reachOnly = new Set<ScopeBreak>();
  const unplaced = new Set<NativeScopeStep>();
  const frames = framesOf(evidence.readings);
  const repeated = duplicateNames(evidence.readings);
  for (const same of groups.values()) {
    const { file, region, operator, change } = same[0]!;
    const id = scopeBreakKey(file, region);
    const matches = recorded.get(id) ?? [];
    const differentCuts = matches.length > 1;
    const framing = frames.get(file);
    // The scope's frame may own one row while a diff left an old row unpaired.
    // Readings of one cut still cannot disambiguate occurrences of the same path.
    const placed = matches.filter((one) => !differentCuts || one.readings.includes(framing!) ||
      one.readings.some((at) => (evidence.readings[at]!.toFrame?.get(file)?.length ?? 0) === 0));
    const [breakKind, name, path] = region.split('\0');
    const named = owners.get(`${file}\0${name}`) ?? [];
    const active = breakKind === 'function' ? named.filter((fn) => fn.path === path) : named;
    const contains = (fn: NativeScopeStep, candidate: GrowJoined): boolean => fn.startLine <= candidate.region.startLine && candidate.region.endLine <= fn.endLine;
    const [row] = placed;
    if (row === undefined || placed.length !== 1 || row.unpaired === true) {
      for (const fn of active) if (matches.length === 0 || matches.some((candidate) => candidate.unpaired === true || contains(fn, candidate))) unplaced.add(fn);
      if (row === undefined || placed.length !== 1) continue;
    }
    // A branch or continuation belongs to its enclosing function. Ambiguous owners leave the break unplaced.
    const enclosing = active.filter((fn) => contains(fn, row));
    const [owner] = enclosing;
    if (owner === undefined) continue;
    if (enclosing.length !== 1) {
      for (const fn of enclosing) unplaced.add(fn);
      continue;
    }
    if (same.some((one) => one.inventoryMissing === true)) unplaced.add(owner);
    const { kind, startLine, endLine } = row.region;
    const detail = { operator, ...(change === undefined ? {} : { change }), lines: [startLine, endLine] as const, region: kind };
    const views = [
      ...(same.some((one) => one.askedOnly !== true) ? [byStep] : []),
      ...(row.unpaired === true ? [] : [framed]),
    ];
    const show = (one: ScopeBreak): void => {
      for (const view of views) {
        const shown = view.get(owner) ?? [];
        shown.push(one);
        view.set(owner, shown);
      }
    };
    if (differentCuts) {
      show({ ...detail, state: 'unknown', differentCuts: true, layers: [] });
      continue;
    }
    const judgments = findJudgments(same);
    const seen = candidatesFor(id, row);
    // A caller can reach the forced condition without taking the original branch.
    const condition = same.find((one) => one.condition !== undefined)?.condition;
    const callers = operator === 'alwaysTaken' ? conditionCandidates(row, condition, recorded, evidence.readings) : undefined;
    const layers = callers === undefined ? seen.layers : withConditionCallers(seen.layers, callers.layers, judgments);
    const answers = layers.map((layer) => layerAnswer(
      callers?.unknown.has(layer.kind) === true ? { ...layer, uncertain: true } : layer,
      judgments, change !== undefined, evidence.limit, repeated,
    ));
    const shown = answers.map(({ detail }) => detail);
    const state = stateOf(shown, seen.unread || (callers?.unknown.size ?? 0) > 0);
    const one = { ...detail, state, layers: shown };
    if (change === undefined && answers.some(({ uncontestedStop }) => uncontestedStop)) reachOnly.add(one);
    show(one);
  }
  return {
    byStep,
    framed,
    reachOnly,
    unplaced,
    entry: ({ file, name, path, startLine, endLine }) => {
      const key = scopeBreakKey(file, regionKey({ kind: 'function', name, path, source: true }));
      const matches = recorded.get(key)?.filter((row) => row.unpaired !== true && row.region.startLine === startLine && row.region.endLine === endLine);
      return matches?.length === 1 ? matches[0] : undefined;
    },
  };
}

function conditionCandidates(
  branch: GrowJoined,
  condition: KeptBreak['condition'],
  recorded: ReadonlyMap<string, readonly GrowJoined[]>,
  readings: readonly GrowReading[],
): { layers: LayerCandidates[]; unknown: Set<SuiteKind | undefined> } {
  const records: GrowJoined['records'][number][] = [];
  const indexes: number[] = [];
  const unknown = new Set<SuiteKind | undefined>();
  for (const at of branch.readings) {
    const owner = condition?.((key) => {
      const possible = recorded.get(scopeBreakKey(branch.file, key)) ?? [];
      if (possible.length > 1) return null;
      const [row] = possible;
      return row?.records[row.readings.indexOf(at)];
    });
    if (owner == null) {
      unknown.add(readings[at]!.suiteKind);
    } else {
      records.push(owner);
      indexes.push(at);
    }
  }
  return { layers: layerCandidates({ records, readings: indexes }, readings), unknown };
}

const suiteFileKey = ({ suite, file }: Case): string => JSON.stringify([suite, file]);

function withConditionCallers(branch: readonly LayerCandidates[], enclosing: readonly LayerCandidates[], judgments: ReadonlyMap<string, Verdicts>): LayerCandidates[] {
  const layers = new Map(branch.map((layer) => [layer.kind, { ...layer, tests: new Map(layer.tests) }]));
  for (const layer of enclosing) {
    const existing = layers.get(layer.kind);
    const tests = existing?.tests ?? new Map<string, Case>();
    const branchFiles = new Set([...tests.values()].map(suiteFileKey));
    const possible: MissingCase[] = [];
    for (const [key, test] of layer.tests) {
      if (tests.has(key)) continue;
      const verdicts = judgments.get(key);
      if (verdicts === undefined) {
        const replay = test.suite !== undefined && branchFiles.has(suiteFileKey(test));
        possible.push({ ...test, conditionUnknown: true, ...(replay ? { conditionReplay: true } : {}) });
      } else if (verdicts.has('survived') || stoppedUnder(verdicts)) tests.set(key, test);
    }
    const uncertain = layer.uncertain || (existing?.uncertain ?? false);
    if (tests.size > 0 || possible.length > 0 || uncertain) layers.set(layer.kind, { ...layer, tests, possible, uncertain });
  }
  return [...layers.values()];
}

/** A kept region's key, under the file of the recorded scope row. */
function scopeBreakKey(file: string, region: string): string {
  return `${file}\0${region}`;
}
