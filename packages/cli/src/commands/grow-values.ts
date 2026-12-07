// compass: variance-authority.reach
/**
 * The values section `variance grow --function` adds under each function it
 * names: what the stories of the cases the record says ran the function note
 * it was handed (`listStories`, `readRoute`), and the guards it tests its
 * parameters with, read by `regionGuards` in the text its rows were cut from.
 * Which classes no case handed a guard tells apart is `valuesOf`'s. Nothing
 * runs: a function no story reached says which test files to record one with.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { listStories, readRoute, type Route, type Step, type Stop } from '@variance-authority/sense/story';
import { growCallers, regionGuards, statesOf, valuesOf, type GrowReading, type GrowRegion, type ParameterValues, type StateAxis, type StateOutcomes } from '@variance-authority/sense/test-selection';

/** The record a file's rows are said in, as `regionGuards` takes it. */
type RecordOfRows = NonNullable<Parameters<typeof regionGuards>[1] extends ReadonlyMap<string, infer Record> ? Record : never>;

/** What one function was handed, by the stories of the cases that ran it. */
export interface FunctionValues {
  readonly file: string;
  readonly name: string;
  readonly startLine: number;
  /** How many cases' stories reached the function. */
  readonly stories: number;
  readonly params: readonly ParameterValues[];
  /** When no story reached it: the test files of the cases the record says ran it, to run with the story variable. */
  readonly record?: readonly string[];
  /** Why its guards were not read: every class is then listed as handed, and none as unhanded. */
  readonly guardsUnread?: string;
  /** A generator: the story tap hands nothing of its calls. */
  readonly generator?: true;
  /** How many of the stories that reached it kept only part of what was recorded: a class handed or a state reached in what they dropped is not listed. */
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
  /** The nearest, no more than `--limit` of them. */
  readonly missing: readonly { readonly outcomes: StateOutcomes; readonly like: CaseName; readonly but: readonly { readonly name: string; readonly value: string }[] }[];
  /** How many states none reached, those `missing` leaves out counted. */
  readonly unreached: number;
}

/** Each touched function of the area, as `areaOf` says it by id, with what its cases' stories say it was handed. */
export function valuesRead(
  root: string,
  regions: ReadonlyMap<string, GrowRegion>,
  readings: readonly GrowReading[],
  cuts: ReadonlyMap<string, RecordOfRows | undefined>,
  limit: number,
): readonly FunctionValues[] {
  // Every row by its id, guarded or not: a region to read says no id of its own.
  const functions = [...regions].filter(([, row]) => row.role === 'touched' && row.region === 'function')
    .sort(([, a], [, b]) => codeUnitOrder(a.file, b.file) || a.startLine - b.startLine);
  const files = new Set(functions.map(([, row]) => row.file));
  // Only a module's text is read for guards, and only a module's calls are told by a story's `handed` notes.
  const guards = regionGuards(root, new Map([...cuts].filter(([file]) => files.has(file))));
  const told = functions.filter(([, row]) => guards.has(row.file));
  const stories = listStories(root);
  const routes = new Map<string, Route>();
  const routeOf = (path: string): Route => {
    let route = routes.get(path);
    if (route === undefined) routes.set(path, route = readRoute(root, path));
    return route;
  };
  return told.flatMap(([id, row]): FunctionValues[] => {
    const joined = growCallers(readings, id);
    const cases = new Set((joined?.callers ?? []).map((test) => `${test.file}\0${test.name}`));
    const read = guards.get(row.file);
    const unread = read !== undefined && 'unread' in read ? read.unread : undefined;
    const own = read === undefined || 'unread' in read ? undefined : read.find((fn) => fn.address === joined?.region.address);
    const at = { file: row.file, name: row.name, startLine: row.startLine };
    if (own?.generator === true) return [{ ...at, stories: 0, params: [], generator: true }];
    const reaching = stories
      .filter((entry) => cases.has(`${entry.file}\0${entry.name}`))
      .map((entry) => ({ case: `${entry.file}\0${entry.name}`, route: routeOf(entry.path) }))
      .map((one) => ({ ...one, notes: handedAt(one.route, row) }))
      .filter((one) => one.notes.length > 0);
    // A function of no parameter that no story noted a value of has nothing to say.
    if (reaching.length === 0 && own !== undefined && own.parameters.length === 0) return [];
    const incomplete = reaching.filter(({ route }) => route.untaped > 0 || (route.unnoted ?? 0) > 0 || route.lost === true).length;
    const reached = new Set(reaching.map((one) => one.case)).size;
    const states = statesOf(own?.parameters ?? [], own?.guards ?? [], reaching, limit);
    return [{
      ...at,
      stories: reached,
      params: valuesOf(own?.parameters ?? [], own?.guards ?? [], reaching),
      ...(reached === 0 ? { record: [...new Set([...cases].map((key) => key.split('\0')[0]!))].sort(codeUnitOrder) } : {}),
      ...(unread === undefined ? {} : { guardsUnread: unread }),
      ...(incomplete === 0 ? {} : { incomplete }),
      ...(states.reached.length === 0 ? {} : {
        states: {
          axes: states.axes,
          reached: states.reached.map((state) => ({ outcomes: state.outcomes, cases: state.cases.map(caseName) })),
          missing: states.missing.map((state) => ({ ...state, like: caseName(state.like) })),
          unreached: states.unreached,
        },
      }),
    }];
  });
}

/**
 * Every `handed` note one story says at the function's stops: a place of its
 * file and name that starts where the row does, so two declarations of one
 * name are two. A story told on a text where the function starts elsewhere
 * says nothing of it.
 */
function handedAt(route: Route, row: GrowRegion): readonly string[] {
  const notes: string[] = [];
  const walk = (each: readonly Step<Stop>[]): void => {
    for (const step of each) {
      if ('repeat' in step) walk(step.repeat);
      else if ('place' in step.token && step.token.place.file === row.file && step.token.place.name === row.name && step.token.place.startLine === row.startLine) {
        for (const said of step.token.said ?? []) if (said.startsWith('handed ')) notes.push(said);
      }
    }
  };
  walk(route.before);
  walk(route.route);
  return notes;
}

/** A case as the stories key it, `file\0name`, by its file and its name. */
function caseName(key: string): CaseName {
  const at = key.indexOf('\0');
  return { file: key.slice(0, at), name: key.slice(at + 1) };
}
