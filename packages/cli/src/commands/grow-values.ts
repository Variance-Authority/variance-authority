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
import { listStories, readRoute, type Step, type Stop } from '@variance-authority/sense/story';
import { regionGuards, valuesOf, type GrowReading, type GrowRegion, type ParameterValues } from '@variance-authority/sense/test-selection';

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
}

/** Each touched function row of the area with what its cases' stories say it was handed. */
export function valuesRead(
  root: string,
  rows: readonly GrowRegion[],
  readings: readonly GrowReading[],
  cuts: ReadonlyMap<string, RecordOfRows | undefined>,
): readonly FunctionValues[] {
  const functions = rows.filter((row) => row.role === 'touched' && row.region === 'function');
  if (functions.length === 0) return [];
  const files = new Set(functions.map((row) => row.file));
  const guards = regionGuards(root, new Map([...cuts].filter(([file]) => files.has(file))));
  const stories = listStories(root);
  return functions.map((row) => {
    const cases = casesOf(row, readings);
    const notes = stories
      .filter((entry) => cases.has(`${entry.file}\0${entry.name}`))
      .map((entry) => ({ case: `${entry.file}\0${entry.name}`, notes: handedAt(root, entry.path, row) }))
      .filter((one) => one.notes.length > 0);
    const read = guards.get(row.file);
    const unread = read !== undefined && 'unread' in read ? read.unread : undefined;
    const own = read === undefined || 'unread' in read ? [] : read.filter((guard) => guard.address.split('\0')[0] === row.name);
    const reached = new Set(notes.map((one) => one.case)).size;
    return {
      file: row.file,
      name: row.name,
      startLine: row.startLine,
      stories: reached,
      params: valuesOf(own, notes),
      ...(reached === 0 ? { record: [...new Set([...cases].map((key) => key.split('\0')[0]!))].sort(codeUnitOrder) } : {}),
      ...(unread === undefined ? {} : { guardsUnread: unread }),
    };
  });
}

/** Every case the readings say called into the function or a part of it, as `file\0name`. */
function casesOf(row: GrowRegion, readings: readonly GrowReading[]): ReadonlySet<string> {
  const cases = new Set<string>();
  for (const reading of readings) {
    for (const change of reading.changes) {
      if (change.file !== row.file) continue;
      for (const region of change.regions) {
        if (region.name !== row.name && !region.name.startsWith(`${row.name}/`)) continue;
        for (const test of region.tests) cases.add(`${test.file}\0${test.name}`);
      }
    }
  }
  return cases;
}

/** Every `handed` note one story says at the function's stops. */
function handedAt(root: string, path: string, row: GrowRegion): readonly string[] {
  const route = readRoute(root, path);
  const notes: string[] = [];
  const walk = (each: readonly Step<Stop>[]): void => {
    for (const step of each) {
      if ('repeat' in step) walk(step.repeat);
      else if ('place' in step.token && step.token.place.file === row.file && step.token.place.name === row.name) {
        for (const said of step.token.said ?? []) if (said.startsWith('handed ')) notes.push(said);
      }
    }
  };
  walk(route.before);
  walk(route.route);
  return notes;
}
