// compass: variance-authority.reach
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { GrowJoined, GrowReading } from './grow-area.js';
import { outcome } from './grow-values-outcome.js';
import type { HandedCandidate, HandedNotes, ParameterGuard } from './grow-values.js';
import { backThrough } from './placed.js';
import { declaredCaseKey } from './range-state.js';
import type { CoveringTest } from './reverse.js';
import { blocksOfTarget, lineGrain } from './source-target.js';
import { storyRunFor } from './story-places.js';
import type { TestPlace as RecordedPlace } from './test-places.js';

/** The hop map of each recorded file, with the directory of the stories taped beside this reading's record. */
interface HopReading extends GrowReading {
  readonly stories?: string;
  readonly places?: ReadonlyMap<string, RecordedPlace>;
  readonly byFile: ReadonlyMap<string, ReadonlyMap<string, number | undefined>>;
}

export interface ValuesHops {
  readonly readings: readonly HopReading[];
  readonly refused: boolean;
}

interface TestPlace {
  readonly file: string;
  readonly hops: number;
}

export interface ClassPlace {
  readonly nearest?: TestPlace;
  /** A nearer file covers the guard line and its recorded inputs would take a different outcome. */
  readonly farther?: TestPlace & { readonly line: number };
  /** A nearer file calls the function and none covers the guard line. */
  readonly noNearer?: number;
  /** Missing evidence precludes a locality claim. */
  readonly reachUnknown?: true;
}

type StoryNote = Pick<HandedNotes, 'case' | 'from' | 'partial' | 'storyRun' | 'stopped' | 'retentionReached'> & { readonly notes: readonly string[] | undefined };
type Shown = ReadonlyMap<string, ReadonlySet<HandedNotes>>;

interface LocatedCase {
  readonly test: CoveringTest;
  readonly key: string;
  readonly storyRun?: string;
  readonly hops?: number;
}

export interface FunctionHops {
  readonly callers: readonly LocatedCase[];
  readonly ambiguous: ReadonlySet<string>;
  readonly guard: (line: number) => readonly LocatedCase[] | undefined;
  readonly stories: ReadonlyMap<string, readonly StoryNote[]>;
}

/** A story belongs to the record it was taped beside. Case titles can be shared across suites. */
function readKey(from: string | undefined, name: string): string {
  return `${from ?? ''}\0${name}`;
}

function byRun(key: string, storyRun: string): string {
  return `${key}\0${storyRun}`;
}

export function functionHops({ file, readings: joined, records }: GrowJoined, { readings, refused }: ValuesHops, stories: readonly StoryNote[]): FunctionHops | undefined {
  const data = readings.map((reading) => ({
    ...reading,
    regions: reading.changes.find((change) => change.file === file)?.regions.map((region) => ({ ...region, source: true })),
    hops: reading.byFile.get(file),
  }));
  const casesOf = (tests: readonly CoveringTest[], reading: (typeof data)[number]): readonly LocatedCase[] =>
    tests.filter((test) => test.loaded !== true).map((test) => {
      const hops = reading.hops?.get(test.file);
      const storyRun = storyRunFor(reading.places?.get(test.file), test);
      return { test, key: readKey(reading.stories, declaredCaseKey(test)), ...(storyRun === undefined ? {} : { storyRun }), ...(hops === undefined ? {} : { hops }) };
    });
  const callers = records.flatMap(({ tests }, at) => casesOf(tests, data[joined[at]!]!));
  if (!callers.some(({ hops }) => hops !== undefined)) return undefined;

  const ids = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const { key, test } of callers) {
    const id = ids.get(key);
    if (id !== undefined && id !== test.id) ambiguous.add(key);
    ids.set(key, test.id);
  }

  const byCase = new Map<string, StoryNote[]>();
  for (const story of stories) {
    if (story.from === undefined || story.storyRun === undefined) continue;
    const key = byRun(readKey(story.from, story.case), story.storyRun);
    (byCase.get(key) ?? byCase.set(key, []).get(key)!).push(story);
  }
  const lines = new Map<number, readonly LocatedCase[] | undefined>();
  const onLine = (line: number): readonly LocatedCase[] | undefined => {
    if (refused || !joined.includes(data.findIndex(({ regions }) => (regions?.length ?? 0) > 0))) return undefined;
    const reached = [];
    for (const reading of data) {
      if (reading.regions === undefined || reading.regions.length === 0) return undefined;
      const at = backThrough(reading.toFrame?.get(file) ?? [], line);
      if (at === undefined || lineGrain(reading.regions, at) !== 'region') return undefined;
      const charged = blocksOfTarget(reading.regions, { file, line: at });
      if (charged.some((region) => region.overwritten?.length || region.stopped?.length)) return undefined;
      const direct = casesOf(charged.flatMap(({ tests }) => tests), reading);
      // A load-only reading cannot say which cases entered the guard. If named cases called in as well, use those.
      if (direct.length === 0 && charged.some((region) => region.loaded === true)) return undefined;
      reached.push(...direct);
    }
    return reached;
  };
  return {
    callers, ambiguous, stories: byCase,
    guard: (line) => {
      if (!lines.has(line)) lines.set(line, onLine(line));
      return lines.get(line);
    },
  };
}

/** Compare known guard outcomes on the actual values, including several values of one class. */
function tellsApart(guard: ParameterGuard, handed: readonly HandedCandidate[], closer: readonly HandedCandidate[]): boolean {
  const near = new Set(closer.map((value) => outcome(guard, value)));
  return near.size > 0 && !near.has('unknown') && handed.every((value) => {
    const way = outcome(guard, value);
    return way !== 'unknown' && !near.has(way);
  });
}

function nearestFor(cases: readonly LocatedCase[]): TestPlace | undefined {
  return cases.flatMap(({ test, hops }) => hops === undefined ? [] : [{ file: test.file, hops }])
    .sort((left, right) => left.hops - right.hops || codeUnitOrder(left.file, right.file))[0];
}

/** The nearest measured handing file per class, with farther-only reach when every nearer case can be read. */
export function classPlaces(
  reach: FunctionHops,
  shown: Shown,
  handed: readonly HandedCandidate[],
  guards: readonly ParameterGuard[],
  omitted: ReadonlySet<StoryNote> | undefined,
): ReadonlyMap<string, ClassPlace> {
  const values = new Map<string, HandedCandidate[]>();
  const notes = new Map<string, Set<StoryNote>>();
  const classes = new Set<string>();
  for (const candidate of handed) {
    classes.add(candidate.class);
    for (const note of shown.get(candidate.shown) ?? []) {
      if (note.from === undefined || note.storyRun === undefined) continue;
      const key = byRun(readKey(note.from, note.case), note.storyRun);
      (values.get(key) ?? values.set(key, []).get(key)!).push(candidate);
      (notes.get(key) ?? notes.set(key, new Set()).get(key)!).add(note);
    }
  }
  const seen = ({ key, storyRun }: LocatedCase): readonly HandedCandidate[] => storyRun === undefined ? [] : values.get(byRun(key, storyRun)) ?? [];
  const whole = ({ test, key, hops, storyRun }: LocatedCase): boolean => {
    if (storyRun === undefined) return false;
    const named = byRun(key, storyRun);
    const stories = reach.stories.get(named);
    const read = notes.get(named);
    return hops !== undefined && test.stopped !== true && !reach.ambiguous.has(key) && stories !== undefined
      && stories.every((story) => story.notes !== undefined && !story.partial && story.stopped !== true && story.retentionReached !== true
        && !story.notes.some((note) => note.endsWith('…')) && read?.has(story) && !omitted?.has(story));
  };
  const places = new Map<string, ClassPlace>();
  for (const kind of classes) {
    const sources = reach.callers.filter((one) => !reach.ambiguous.has(one.key) && seen(one).some((sample) => sample.class === kind));
    const nearest = nearestFor(sources);
    if (nearest === undefined) {
      places.set(kind, { reachUnknown: true });
      continue;
    }
    const samples = sources.flatMap(seen).filter((sample) => sample.class === kind);
    const possible = reach.callers.filter(({ hops }) => hops === undefined || hops < nearest.hops);
    places.set(kind, { nearest });
    if (guards.length === 0 || possible.length === 0) continue;
    if (!possible.every(whole)) {
      places.set(kind, { nearest, reachUnknown: true });
      continue;
    }
    let noNearer: number | undefined;
    for (const guard of guards) {
      const nearer = reach.guard(guard.line)?.filter(({ hops }) => hops === undefined || hops < nearest.hops);
      if (nearer === undefined || !nearer.every(whole)) {
        places.set(kind, { nearest, reachUnknown: true });
        continue;
      }
      if (nearer.length === 0) {
        if (tellsApart(guard, samples, possible.flatMap(seen))) noNearer ??= guard.line;
        continue;
      }
      if (tellsApart(guard, samples, nearer.flatMap(seen))) {
        places.set(kind, { nearest, farther: { ...nearestFor(nearer)!, line: guard.line } });
        break;
      }
    }
    const placed = places.get(kind)!;
    if (noNearer !== undefined && placed.farther === undefined && placed.reachUnknown === undefined) places.set(kind, { nearest, noNearer });
  }
  return places;
}
