// compass: variance-authority.reach
/**
 * `variance grow` over a folder, a package or the project, or over a test
 * file, a case or a journey: one row per function of the area, or of what the
 * test's cases entered, longest first, with its counts for reach, inputs and
 * strength and no score, cut at a limit, and what the answer has not read —
 * the functions no story reached, and the files no kept `proves` verdict
 * judged, each with the test file that would judge it. A decision: every
 * value is read before it is called.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { KeptStrength } from '../janus/kept.js';
import { regionKey } from './region-key.js';
import { layerProves, scopeBreaks, type ScopeBreak, type ScopeLayers } from './grow-layers.js';
import type { NativeScopeGrade, NativeScopeRead, NativeScopeStep } from '../native-scope.js';
import type { GrowAreaOf, GrowJoined, GrowKind, GrowReading } from './grow-area.js';
import type { FunctionValues } from './grow-values-read.js';

interface StepCandidate {
  readonly suite?: string;
  readonly file: string;
}

type Step = { readonly state: 'held' | 'unknown' } | {
  readonly state: 'gap';
  readonly candidates: readonly StepCandidate[];
  readonly moreCandidates?: number;
};

/** One function of the area, with what the record, the stories and the kept verdicts count of it. */
export interface ScopeFunction {
  readonly file: string;
  readonly name: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly lines: number;
  /** The cases that called into it: its own package's, and the rest's, with the kind `unknown` when the records read cannot settle it. Absent when the area of its file holds no region of its lines and name. */
  readonly reach?: { readonly kind: GrowKind; readonly own: number; readonly foreign: number };
  /** What its cases' stories say it was handed: absent when its values were not read. */
  readonly inputs?: { readonly stories: number; readonly unhanded?: number; readonly generator?: true; readonly guardsUnread?: true };
  /** What the kept `proves` verdicts say of it: absent when none judged it. */
  readonly strength?: KeptStrength;
  /** The kept breaks read by layer, up to the number asked. */
  readonly breaks?: readonly ScopeBreak[];
  readonly moreBreaks?: number;
  /** Under a test, what the current breaks asked of this step establish. */
  readonly step?: Step;
  /** The grade the record gives it, the one requirement it still misses, and the regions no case entered. */
  readonly grade?: string;
  readonly next?: 'enter' | 'half' | 'every' | 'breaks';
  readonly missing?: readonly { readonly startLine: number; readonly endLine: number }[];
  readonly flexible?: true;
  readonly provisional?: true;
}

/** The area's answer: the first `rows` functions, longest first, how many there are, and what was not read, `limit` named of each. */
export interface ScopeAnswer {
  readonly functions: readonly ScopeFunction[];
  /** How many functions the area holds: those past `functions` were left out. */
  readonly total: number;
  /** Functions no story reached: those a case ran, the `limit` test files that ran most of them, how many test files in all, and those no case ran. */
  readonly unstoried: { readonly functions: number; readonly record: readonly string[]; readonly files: number; readonly unrun: number };
  /** Files no kept verdict judged, by their longest function: the first `limit`, each with a test file whose cases ran it, how many in all, and how many no case ran. */
  readonly unproved: { readonly files: number; readonly judge: readonly { readonly file: string; readonly test: string }[]; readonly unrun: number };
  /** How many functions of the area's files a comment leaves out of the recording: none has a grade or is among those no case ran. Absent when none is. */
  readonly leftOut?: number;
  /** The requested median, function counts by grade, and listed scopes. The code map names packages when it answers. */
  readonly grades: {
    /** Absent when the requested scopes hold no eligible grade. */
    readonly median?: string;
    readonly counts: readonly number[];
    readonly below: number;
    readonly scopes: readonly (Readonly<Omit<NativeScopeGrade, 'counts'>> & { readonly counts: readonly number[] })[];
    readonly rolesRead?: boolean;
    readonly fixHistoryComplete?: boolean;
    /** How many recorded files of the area are in no grade because git ignores them; absent when none is. */
    readonly ignored?: number;
    /** `false` when git did not say of every recorded file whether it ignores it, so an ignored one may be graded; absent otherwise. */
    readonly ignoredRead?: boolean;
    readonly provisional?: true;
  };
  /** Under a test: how many of its cases the records hold, and those that stopped before they finished, the first `limit` and how many. */
  readonly cases?: { readonly read: number; readonly stopped: readonly string[]; readonly stoppedCases: number };
  /** Under a test, the step counts over every function its recorded cases entered. */
  readonly steps?: { readonly held: number; readonly gap: number; readonly unknown: number };
}

/**
 * What a folder's or a test's answer reads next, or why it is refused: a reader that could not read the record, a
 * folder no run of `read` loaded a file under, or a test none of whose cases it could choose. The files are those of
 * the rows shown and a test's off-page judged steps. `asked` names the test as the answer says it: the file and case
 * the reader chose by the name asked, as `ask grep --test --name` does, numbered as the record numbers it.
 */
export function scopePlan(
  scopes: readonly string[],
  read: readonly string[],
  listed: NativeScopeRead | { readonly unread: string },
  enteredBy?: { readonly file: string; readonly name?: string },
): { readonly refusal: string } | { readonly listed: NativeScopeRead; readonly files: readonly string[]; readonly asked?: string } {
  const chose = ('unread' in listed ? undefined : listed.chose) ?? enteredBy?.name;
  const asked = enteredBy === undefined ? undefined : `${enteredBy.file}${chose === undefined ? '' : `:${chose}`}`;
  if ('unread' in listed) return { refusal: `\`${(asked === undefined ? scopes : [asked]).join('`, `')}\` was not read: ${listed.unread}.` };
  if (listed.unchosen != null) return { refusal: `${listed.unchosen} Read: ${read.join(', ')}.` };
  const [empty] = listed.empty;
  if (empty !== undefined) {
    return { refusal: `\`${empty}\` is a folder that holds no recorded source file: no run of ${read.join(', ')} loaded a file under it. Ask with a folder that holds source a suite ran.` };
  }
  return { listed, files: [...new Set([...listed.rows, ...(listed.judgedSteps ?? [])].map((row) => row.file))].sort(codeUnitOrder), ...(asked === undefined ? {} : { asked }) };
}

/**
 * The answer over the rows `read` shows, and under a test, its step counts: `now` is the area of their files;
 * `values` what `readGrowValues` said of those files, and `strength` what `keptStrength` read of them.
 */
export function scopeAnswer(
  read: NativeScopeRead,
  now: Pick<GrowAreaOf, 'regions' | 'rows'> | undefined,
  values: readonly FunctionValues[],
  strength: ReadonlyMap<string, ReadonlyMap<string, KeptStrength>>,
  layerRead?: ScopeLayers,
): ScopeAnswer {
  // A function is its lines and name: `areaOf` folds callbacks of one name on the same lines into one, and so does the reader.
  const at = (file: string, startLine: number, endLine: number, name: string): string => `${file}\0${startLine}\0${endLine}\0${name}`;
  const valued = new Map(values.map((one) => [`${one.file}\0${one.startLine}\0${one.name}`, one]));
  // bound: regions of the displayed and judged files the scope supplied.
  const regions = new Map([...(now?.regions ?? [])].filter(([, region]) => region.region === 'function').map(([, region]) => [at(region.file, region.startLine, region.endLine, region.name), region]));
  const entered = [...read.rows, ...(read.judgedSteps ?? [])];
  const steps = read.cases == null ? undefined : { held: 0, gap: 0, unknown: read.total };
  const compared = layerRead === undefined || now === undefined ? undefined : scopeBreaks(layerRead, now.rows, entered);
  const shown = new Map<NativeScopeStep, Step>();
  if (steps !== undefined && compared !== undefined && layerRead !== undefined) {
    for (const [index, fn] of entered.entries()) {
      const breaks = compared.framed.get(fn)?.filter((one) => !compared.reachOnly.has(one));
      if (breaks === undefined || breaks.length === 0) continue;
      const gap = breaks.some((one) => one.state === 'gap');
      if (!gap && (compared.unplaced.has(fn) || !breaks.every((one) => one.layers.some(layerProves)))) continue;
      const entry = compared.entry(fn);
      if (entry === undefined) continue;
      const state = gap ? 'gap' : 'held';
      steps[state]++;
      steps.unknown--;
      if (index < read.rows.length) shown.set(fn, state === 'gap' ? { state, ...stepCandidates(entry, layerRead.readings, layerRead.limit) } : { state });
    }
  }
  let breakDetails = layerRead?.limit ?? 0;
  const functions = read.rows.map((fn): ScopeFunction => {
    const { file, name, path, startLine, endLine, grade, next, missing, flexible, provisional } = fn;
    const found = regions.get(at(file, startLine, endLine, name));
    const key = regionKey({ kind: 'function', name, path, source: true });
    const judged = strength.get(file)?.get(key);
    const placed = (steps === undefined ? compared?.byStep : compared?.framed)?.get(fn);
    const breaks = grade === undefined || flexible ? placedProofs(placed) : placed;
    const detail = breaks?.slice(0, breakDetails);
    breakDetails -= detail?.length ?? 0;
    const moreBreaks = (breaks?.length ?? 0) - (detail?.length ?? 0);
    const value = valued.get(`${file}\0${startLine}\0${name}`);
    const step: Step | undefined = steps === undefined ? undefined : shown.get(fn) ?? { state: 'unknown' };
    return {
      file,
      name,
      startLine,
      endLine,
      lines: endLine - startLine + 1,
      ...(found === undefined ? {} : { reach: { kind: found.kind, own: found.own ?? 0, foreign: found.foreign.cases } }),
      ...(value === undefined ? {} : { inputs: inputsOf(value) }),
      ...(judged === undefined ? {} : { strength: judged }),
      ...(detail === undefined ? {} : { breaks: detail }),
      ...(moreBreaks === 0 ? {} : { moreBreaks }),
      ...(step === undefined ? {} : { step }),
      ...(grade === undefined ? {} : { grade }),
      ...(next === undefined ? {} : { next }),
      ...(missing === undefined ? {} : { missing }),
      ...(flexible === undefined ? {} : { flexible }),
      ...(provisional === undefined ? {} : { provisional }),
    };
  });
  return {
    functions,
    total: read.total,
    unstoried: { functions: read.unstoried, record: read.record, files: read.recordFiles, unrun: read.unrun },
    unproved: { files: read.unjudged, judge: read.judge, unrun: read.unrunFiles },
    grades: read.grades,
    ...(read.leftOut === 0 ? {} : { leftOut: read.leftOut }),
    ...(read.cases == null ? {} : { cases: { read: read.cases, stopped: read.stopped, stoppedCases: read.stoppedCases } }),
    ...(steps === undefined ? {} : { steps }),
  };
}

function placedProofs(breaks: readonly ScopeBreak[] | undefined): readonly ScopeBreak[] | undefined {
  const proofs = breaks?.filter(({ layers }) => layers.some(({ proven, moreProven }) => proven.length > 0 || moreProven > 0));
  if (proofs === undefined || proofs.length === 0) return undefined;
  return proofs.map((one) => ({ ...one, layers: one.layers.map(({ missing: _missing, moreMissing: _moreMissing, ...layer }) => layer) }));
}

/** Candidate files are those of recorded cases that entered the step, under each reading's own suite. */
function stepCandidates(entry: GrowJoined, readings: readonly GrowReading[], limit: number): Pick<Extract<Step, { state: 'gap' }>, 'candidates' | 'moreCandidates'> {
  const seen = new Map<string, StepCandidate>();
  for (const [at, record] of entry.records.entries()) {
    const { suite } = readings[entry.readings[at]!]!;
    for (const { file, loaded } of record.tests) {
      if (loaded === true) continue;
      seen.set(`${suite ?? ''}\0${file}`, { file, ...(suite === undefined ? {} : { suite }) });
    }
  }
  const sorted = [...seen.values()].sort((a, b) => codeUnitOrder(a.suite ?? '', b.suite ?? '') || codeUnitOrder(a.file, b.file));
  const more = sorted.length - limit;
  return { candidates: sorted.slice(0, limit), ...(more > 0 ? { moreCandidates: more } : {}) };
}

function inputsOf(value: FunctionValues): NonNullable<ScopeFunction['inputs']> {
  if (value.generator === true) return { stories: value.stories, generator: true };
  if (value.stories === 0) return { stories: 0 };
  if (value.guardsUnread !== undefined) return { stories: value.stories, guardsUnread: true };
  return { stories: value.stories, unhanded: value.params.reduce((sum, param) => sum + param.unhanded.length, 0) };
}
