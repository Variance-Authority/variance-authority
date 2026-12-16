// compass: variance-authority.reach
/**
 * The values section `variance grow --function` adds under each function it
 * names: what the stories of the cases the record says ran the function note
 * it was handed, as the caller reads them, and the guards it tests its
 * parameters with, read by `regionGuards` in the text its rows were cut from.
 * The reader pairs each story cycle with the snapshot that supplied its cases
 * and projects the recorded hops and guard-line reach. `valuesOf` decides class placement and which classes
 * guards tell apart, `ranked` orders the classes, and `statesOf` finds the
 * guard states the calls reached. A function no story reached says which
 * test files to record one with.
 */

import { dirname, resolve } from 'node:path';
import type { Relations } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { storyDirectory } from '../story/directory.js';
import type { Route, StoryEntry, listStories, readRoute } from '../story/read.js';
import { unrendered } from '../story/rendered.js';
import { numbered } from '../story/view.js';
import { readStoryRuns } from './commit-runs.js';
import { storyRunsOver } from './commit-runs-text.js';
import type { StateMoves } from './grow-moves.js';
import { statesOf, type StateAxis, type StateOutcomes } from './grow-states.js';
import { BINDING } from './grow-values-notes.js';
import { valuesOf, type FunctionHops, type LocatedCase, type ParameterValues, type StoryNote } from './grow-values.js';
import { ranked } from './grow-values-rank.js';
import { regionGuards, type RecordOfRows } from './region-effects.js';
import type { GrowAreaOf, GrowJoined, GrowReading, GrowRegion } from './grow-area.js';
import { backThrough } from './placed.js';
import { declaredCaseKey } from './range-state.js';
import { recordDigestAt } from './record-base.js';
import type { CoveringTest } from './reverse.js';
import { blocksOfTarget, lineGrain } from './source-target.js';
import { storyRunFor, testPlaces, type TestPlace as RecordedPlace } from './test-places.js';

/** What one function was handed, by the stories of the cases that ran it. */
export interface FunctionValues {
  readonly file: string;
  readonly name: string;
  readonly startLine: number;
  /** How many cases' stories reached the function. */
  readonly stories: number;
  /**
   * As shown: each run of one entry's classes not handed in `ranked`'s order, a value seen in more kinds first, then by
   * tier and line; an entry whose classes another's part is listed once a run. An entry that lists none stays before the
   * entry `valuesOf` put after it.
   */
  readonly params: readonly ParameterValues[];
  /** When no story reached it: the test files of the cases the record says ran it, to run with the story variable. */
  readonly record?: readonly string[];
  /** Why its guards were not read: every class is then listed as handed, and none as unhanded. */
  readonly guardsUnread?: string;
  /** A generator: the story tap hands nothing of its calls. */
  readonly generator?: true;
  /** How many of the stories that reached it kept only part of what was recorded: a class handed, a state reached or a move made in what they dropped is not listed. */
  readonly incomplete?: number;
  /** Its calls as states of its guards, when a story reached it and a guard reads a parameter: `statesOf`'s, with each case named. */
  readonly states?: FunctionStates;
}

/** A case, by its test file and its name. */
export interface CaseName {
  readonly file: string;
  readonly name: string;
}

/** The states a function's calls reached, and those its guards allow that none did, each said with the case nearest it. */
export interface FunctionStates {
  readonly axes: readonly StateAxis[];
  readonly reached: readonly { readonly outcomes: StateOutcomes; readonly cases: readonly CaseName[] }[];
  /** The nearest, no more than `limit` of them. */
  readonly missing: readonly { readonly outcomes: StateOutcomes; readonly like: CaseName; readonly but: readonly { readonly name: string; readonly value: string }[] }[];
  /** How many states none reached, those `missing` leaves out counted. */
  readonly unreached: number;
  /** Where two or more were reached: the moves one component instance made between them, with each case named, and those none made. */
  readonly moves?: StateMoves<CaseName>;
}

/** The checkout's stories, as `listStories` lists them, and how to read one's route, as `readRoute` does. */
export interface StoriesHeld {
  readonly entries: readonly StoryEntry[];
  readonly route: (path: string) => Route;
  /** The per-suite import hops for the functions explicitly asked. */
  readonly hops?: ValuesHops | undefined;
}

interface ValuesArea {
  readonly now: Pick<GrowAreaOf, 'regions' | 'rows' | 'changed'>;
  readonly cuts: ReadonlyMap<string, RecordOfRows | undefined>;
  readonly readings: readonly GrowReading[];
  readonly records: readonly { readonly at?: string; readonly snapshot?: string; readonly storySnapshot?: string }[];
  readonly graph: () => Promise<Relations>;
  readonly refused: readonly { readonly suite: string }[];
}

interface ValuesReaders {
  readonly listStories: typeof listStories;
  readonly readRoute: typeof readRoute;
  readonly snapshotHops: (snapshot: string, point: { readonly file: string }, relations: Relations) =>
    Promise<ReadonlyMap<string, number | undefined> | undefined>;
}

/**
 * Capture the coverage snapshot's digest before reading the matching case index.
 * Only named-function Values can use the digest.
 */
export function captureGrowSnapshot(functions: readonly string[], snapshot: string | undefined): string | undefined {
  return functions.length === 0 || snapshot === undefined ? undefined : storySnapshotDigest(snapshot);
}

/** Digest of a snapshot for story provenance, absent when its bytes cannot be read. */
function storySnapshotDigest(snapshot: string): string | undefined {
  try {
    return recordDigestAt(snapshot);
  } catch {
    return undefined;
  }
}

/**
 * Read Values for Grow's named functions or for an area without a change.
 * A scope can pass the stories it already listed. Locality uses only the
 * snapshots still paired with the named functions' case readings.
 */
export async function readGrowValues(
  { root, functions, limit }: { readonly root: string; readonly functions: readonly string[]; readonly limit: number },
  area: ValuesArea,
  { listStories, readRoute, snapshotHops }: ValuesReaders,
  listed?: readonly StoryEntry[],
): Promise<readonly FunctionValues[] | undefined> {
  const { now, cuts, records } = area;
  if (now.changed && functions.length === 0) return undefined;
  const entries = listed ?? listStories(root);
  // Guards and story routes both open snapshots. Read them before a hop walk can lose its snapshot.
  const plan = planValues(root, now, cuts, {
    entries,
    // An area needs only what each place said. Drawing the whole route costs minutes over thousands of functions.
    route: (path) => readRoute(root, path, now.changed ? {} : { said: true }),
  });
  const hops = entries.length === 0 || !records.some(({ storySnapshot }) => storySnapshot !== undefined)
    ? undefined : await valueHops(area, plan.files, snapshotHops);
  return valuesFrom(plan, limit, hops);
}

async function valueHops(
  { readings, records, graph, refused }: ValuesArea,
  files: ReadonlySet<string>,
  snapshotHops: ValuesReaders['snapshotHops'],
): Promise<ValuesHops> {
  const measured = [];
  for (const [at, reading] of readings.entries()) {
    const { snapshot, storySnapshot, at: commit } = records[at]!;
    const byFile = new Map<string, ReadonlyMap<string, number | undefined>>();
    let places;
    if (snapshot !== undefined && storySnapshot !== undefined) {
      const runs = storyRunsOver(await readStoryRuns(snapshot), storySnapshot);
      if (runs?.storySnapshot !== undefined) {
        const tests = new Set(reading.changes.flatMap(({ regions }) => regions.flatMap(({ tests }) => tests.map(({ file }) => file))));
        places = testPlaces({ commit, runs, tests: [...tests] }).places;
        const relations = await graph();
        for (const { file, regions } of reading.changes) {
          if (!files.has(file) || regions.length === 0) continue;
          const hops = await snapshotHops(snapshot, { file }, relations).catch(() => undefined);
          if (hops !== undefined) byFile.set(file, hops);
        }
        // Placements and hops must still describe the snapshot that supplied the case record.
        if (storySnapshotDigest(snapshot) !== storySnapshot) {
          places = undefined;
          byFile.clear();
        }
      }
    }
    measured.push({
      ...reading, byFile, ...(snapshot === undefined ? {} : { stories: resolve(storyDirectory(snapshot)) }),
      ...(places === undefined ? {} : { places }),
    });
  }
  return { readings: measured, refused: refused.length > 0 };
}

/** Select function rows for Values, with their IDs from the area. A named change narrows the rows to touched functions. */
function valueFunctions(now: Pick<GrowAreaOf, 'regions' | 'changed'>): [string, GrowRegion][] {
  return [...now.regions].filter(([, row]) => (!now.changed || row.role === 'touched') && row.region === 'function');
}

/**
 * Each touched function of `now`, `areaOf`'s answer, or with no change named each function of the area, with what its cases'
 * stories say it was handed, in file and line order, and no more than `limit` of the states its guards allow that
 * no call reached. Only the routes of a function's cases are read, each once.
 */
export function valuesRead(
  root: string,
  now: Pick<GrowAreaOf, 'regions' | 'rows' | 'changed'>,
  cuts: ReadonlyMap<string, RecordOfRows | undefined>,
  limit: number,
  held: StoriesHeld,
): readonly FunctionValues[] {
  return valuesFrom(planValues(root, now, cuts, held), limit, held.hops);
}

function planValues(
  root: string,
  now: ValuesArea['now'],
  cuts: ValuesArea['cuts'],
  held: Pick<StoriesHeld, 'entries' | 'route'>,
) {
  // Every row by its id, guarded or not: a region to read says no id of its own.
  const functions = valueFunctions(now)
    .sort(([, a], [, b]) => codeUnitOrder(a.file, b.file) || a.startLine - b.startLine);
  const files = new Set(functions.map(([, row]) => row.file));
  // Only a module's text is read for guards, and only a module's calls are told by a story's `handed` notes.
  const guards = regionGuards(root, new Map([...cuts].filter(([file]) => files.has(file))));
  const modular = functions.filter(([, row]) => guards.has(row.file));
  // Each case's stories, by the case and in the order they are listed, so a function looks up its own cases rather
  // than scanning every story.
  const stories = new Map<string, { at: number; entry: StoryEntry }[]>();
  held.entries.forEach((entry, at) => {
    const key = `${entry.file}\0${entry.name}`;
    (stories.get(key) ?? stories.set(key, []).get(key)!).push({ at, entry });
  });
  const told = new Map<string, Told>();
  const toldBy = (path: string): Told => {
    let story = told.get(path);
    if (story === undefined) told.set(path, story = toldOf(held.route(path)));
    return story;
  };
  const readFunctions = modular.map(([id, row]) => {
    const joined = now.rows.get(id);
    const cases = new Set((joined?.callers ?? []).map((test) => `${test.file}\0${test.name}`));
    const read = guards.get(row.file);
    const unread = read !== undefined && 'unread' in read ? read.unread : undefined;
    const own = read === undefined || 'unread' in read ? undefined : read.find((fn) => fn.address === joined?.region.address);
    const at = { file: row.file, name: row.name, startLine: row.startLine };
    const ran = own?.generator === true ? [] : [...cases].flatMap((key) => stories.get(key) ?? []).sort((a, b) => a.at - b.at)
      .map(({ entry }) => {
        const { partial, pages, unordered, handed } = toldBy(entry.path);
        const key = placeKey(row);
        return {
          case: `${entry.file}\0${entry.name}`, partial,
          ...(pages ? { pages } : {}), ...(unordered.has(key) ? { unordered: true as const } : {}),
          from: dirname(entry.path),
          ...(entry.storyRun === undefined ? {} : { storyRun: entry.storyRun }),
          ...(entry.stopped === true ? { stopped: true as const } : {}),
          ...(entry.retentionReached === true ? { retentionReached: true as const } : {}),
          notes: handed.get(key),
        };
      });
    return { at, cases, joined, own, ran, unread };
  });
  return { files, readFunctions };
}

function valuesFrom({ readFunctions }: ReturnType<typeof planValues>, limit: number, hops: StoriesHeld['hops']): readonly FunctionValues[] {
  return readFunctions.flatMap(({ at, cases, joined, own, ran, unread }): FunctionValues[] => {
    if (own?.generator === true) return [{ ...at, stories: 0, params: [], generator: true }];
    const stopping = ran.filter((one): one is typeof one & { notes: readonly string[] } => one.notes !== undefined);
    // A story that stopped at the function and lost what it was handed there, or kept a note cut at the tap's length,
    // kept only part of it.
    const incomplete = stopping.filter(({ partial, notes }) => partial || notes.some((note) => note.endsWith('…'))).length;
    const reaching = stopping.filter((one) => one.notes.length > 0);
    // A function of no parameter and no guard of a value no parameter holds that no story noted a value of has nothing to say.
    if (reaching.length === 0 && own !== undefined && own.parameters.length === 0 && !own.guards.some((guard) => guard.site != null)) return [];
    const reached = new Set(reaching.map((one) => one.case)).size;
    // What a partial story dropped may hold a move, so one that kept no note of the function is told too.
    const calls = ran.filter((one) => one.partial || (one.notes ?? []).length > 0).map((one) => ({ ...one, notes: one.notes ?? [] }));
    // A parameter and each path below it are axes of the states: an object handed again may hold another state there.
    // A value no parameter holds, a call's or a local's, is no axis.
    const states = statesOf(own?.parameters ?? [], (own?.guards ?? []).filter((guard) => guard.site == null && own!.parameters.includes(BINDING.exec(guard.name)![0])), calls, limit);
    const reach = functionHops(joined, hops, ran);
    return [{
      ...at,
      stories: reached,
      params: ranked(valuesOf(own?.parameters ?? [], own?.guards ?? [], reaching, reach)),
      ...(reached === 0 ? { record: [...new Set([...cases].map((key) => key.split('\0')[0]!))].sort(codeUnitOrder) } : {}),
      ...(unread === undefined ? {} : { guardsUnread: unread }),
      ...(incomplete === 0 ? {} : { incomplete }),
      ...(states.reached.length === 0 ? {} : {
        states: {
          axes: states.axes,
          reached: states.reached.map((state) => ({ outcomes: state.outcomes, cases: state.cases.map(caseName) })),
          missing: states.missing.map((state) => ({ ...state, like: caseName(state.like) })),
          unreached: states.unreached,
          ...(states.moves === undefined ? {} : { moves: 'made' in states.moves ? { ...states.moves, made: states.moves.made.map((move) => ({ ...move, cases: move.cases.map(caseName) })) } : states.moves }),
        },
      }),
    }];
  });
}

/** What one story says the functions it stopped at were handed. */
interface Told {
  /** Whether the story dropped visits or notes, or lost a page. */
  readonly partial: boolean;
  /** Whether the case ran in two or more pages, each numbering its instances and objects from one. */
  readonly pages?: true;
  /** Each place two of whose steps one folded loop holds, so its notes stand by step and not in the order they were said. */
  readonly unordered: ReadonlySet<string>;
  /** Every `handed` and `returned` note by the place it stands on ({@link placeKey}): none under a place it stopped at and said nothing of, and no entry for one it never stopped at. */
  readonly handed: ReadonlyMap<string, readonly string[]>;
}

function toldOf(route: Route): Told {
  // Each page document numbers its instances from one, so where a case ran in two, a number says no one instance.
  const told = (said: string): string => (route.documents === undefined ? said : unrendered(said));
  const handed = new Map<string, string[]>();
  const loops = new Map<string, Set<number>>();
  const unordered = new Set<string>();
  for (const { stop, heads } of numbered(route)) {
    if (stop === undefined || !('place' in stop)) continue;
    const key = placeKey(stop.place);
    // A fold adds a loop's passes step by step, so a place at two steps of one loop has its notes gathered by step.
    const within = loops.get(key) ?? loops.set(key, new Set()).get(key)!;
    if (heads.some((head) => within.has(head))) unordered.add(key);
    for (const head of heads) within.add(head);
    let notes = handed.get(key);
    if (notes === undefined) handed.set(key, notes = []);
    for (const said of stop.said ?? []) if (said.startsWith('handed ') || said.startsWith('returned ')) notes.push(told(said));
  }
  return { partial: route.untaped > 0 || (route.unnoted ?? 0) > 0 || route.lost === true, ...(route.documents === undefined ? {} : { pages: true as const }), unordered, handed };
}

/**
 * A function by its file, its name and the line it starts on, so two
 * declarations of one name are two, and a story told on a text where the
 * function starts elsewhere stops at none of its places.
 */
function placeKey({ file, name, startLine }: Pick<GrowRegion, 'file' | 'name'> & { readonly startLine?: number }): string {
  return `${file}\0${name}\0${startLine}`;
}

/** A case as the stories key it, `file\0name`, by its file and its name. */
function caseName(key: string): CaseName {
  const at = key.indexOf('\0');
  return { file: key.slice(0, at), name: key.slice(at + 1) };
}

/** The hop map of each recorded file, with the directory of the stories taped beside this reading's record. */
interface HopReading extends GrowReading {
  readonly stories?: string;
  readonly places?: ReadonlyMap<string, RecordedPlace>;
  readonly byFile: ReadonlyMap<string, ReadonlyMap<string, number | undefined>>;
}

interface ValuesHops {
  readonly readings: readonly HopReading[];
  readonly refused: boolean;
}

/** A story belongs to the record it was taped beside. Case titles can be shared across suites. */
function readKey(from: string | undefined, name: string): string {
  return `${from ?? ''}\0${name}`;
}

function byRun(key: string, storyRun: string): string {
  return `${key}\0${storyRun}`;
}

function functionHops(
  row: GrowJoined | undefined,
  measured: ValuesHops | undefined,
  stories: readonly StoryNote[],
): FunctionHops | undefined {
  if (row === undefined || measured === undefined) return undefined;
  const { file, readings: joined, records } = row;
  const { readings, refused } = measured;
  const data = readings.map((reading) => ({
    ...reading,
    regions: reading.changes.find((change) => change.file === file)?.regions.map((region) => ({ ...region, source: true })),
    hops: reading.byFile.get(file),
  }));
  const casesOf = (tests: readonly CoveringTest[], reading: (typeof data)[number]): readonly (LocatedCase & { readonly id: string })[] =>
    tests.filter((test) => test.loaded !== true).map((test) => {
      const hops = reading.hops?.get(test.file);
      const storyRun = storyRunFor(reading.places?.get(test.file), test);
      const key = readKey(reading.stories, declaredCaseKey(test));
      return {
        file: test.file,
        id: test.id,
        key,
        stopped: test.stopped === true,
        ...(storyRun === undefined ? {} : { storyKey: byRun(key, storyRun) }),
        ...(hops === undefined ? {} : { hops }),
      };
    });
  const callers = records.flatMap(({ tests }, at) => casesOf(tests, data[joined[at]!]!));
  if (!callers.some(({ hops }) => hops !== undefined)) return undefined;

  const ids = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const { key, id } of callers) {
    const prior = ids.get(key);
    if (prior !== undefined && prior !== id) ambiguous.add(key);
    ids.set(key, id);
  }

  const byCase = new Map<string, StoryNote[]>();
  const storyKeys = new Map<StoryNote, string>();
  for (const story of stories) {
    if (story.from === undefined || story.storyRun === undefined) continue;
    const key = byRun(readKey(story.from, story.case), story.storyRun);
    storyKeys.set(story, key);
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
    callers, ambiguous, storyKeys, stories: byCase,
    guard: (line) => {
      if (!lines.has(line)) lines.set(line, onLine(line));
      return lines.get(line);
    },
  };
}
