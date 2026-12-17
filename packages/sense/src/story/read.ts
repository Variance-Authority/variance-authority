/**
 * A story read as a route: the declarations one case went through, in order.
 *
 * The tape is the territory, and the route is a map of it. It is drawn at the
 * grain of a declaration — the function, handler or top level a region belongs
 * to — because the question it answers first is *which parts of the system does
 * this case go through, and in what order*. So a run of visits inside one
 * declaration is one stop, a run of visits made while modules were evaluating
 * is one `loaded` stop naming the files, and a loop is drawn once. Coming back
 * to a caller stays a stop: it is what makes a loop's passes the same steps, so
 * what makes the loop fold.
 *
 * What happened inside a stop is carried on it rather than drawn as more
 * stops: how many times the declaration was entered, and every other region it
 * went into — an arm of an `if`, a loop's body — with how many times. A loop's
 * passes may take different arms and still fold, because the arms are what the
 * pass did inside the stop, not where the route went; a folded stop adds its
 * passes' counts together.
 *
 * `untaken` compares the snapshot with the visits on the tape. It lists each
 * arm no visit reached, before or during the case, including an unwritten
 * `else` when the condition always held. A listed arm stands for its descendants.
 *
 * A region is named from the coverage snapshot, which holds every recorded
 * module's regions by ordinal, and is keyed by its coordinate
 * (`coordinatesOf`), so two declarations of one name stay two stops. A row of
 * the tape names the module's path and the digest of the text it ran; a module
 * the snapshot does not hold under that digest with the count the story
 * recorded — not recorded yet, or recorded from another text — is still on the
 * route, as its file, and is listed under `unresolved`. It is never matched to
 * a region by guess.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { digestOfSha256 } from '@variance-authority/core/format';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { BlockKind } from '../instrument/index.js';
import { askCoverageFile } from '../test-selection/coverage-file.js';
import { BLOCK_KINDS, NO_OWNER } from '../test-selection/format-layout.js';
import type { TestCoverageView } from '../test-selection/format-view.js';
import { findModules } from '../test-selection/lookup.js';
import moduleIds from '../test-selection/module-id.cjs';
import { coordinatesOf, drawersOf } from './region-coordinates.js';
import { NO_LINE } from '../test-selection/written-lines.js';
import { cutText } from './cut.js';
import { recordOfStories, storyDirectories } from './directory.js';
import { foldSteps, type Step } from './fold.js';
import { saidStops } from './said.js';
import stories from './format.cjs';
import { addedTime, extentOf, timeStops, type Extent, type Timing } from './times.js';

/** A declaration a route goes through. */
export interface Place {
  readonly file: string;
  /** The declaration's name path, `Cart/removeItem`; empty for the module's top level. */
  readonly name: string;
  readonly kind: BlockKind;
  /** The coordinate of the region the place is drawn by, `src/cart.ts#Cart/removeItem/entry` — its first region where it has no `entry`; the file alone where the record does not hold its regions. */
  readonly at: string;
  readonly startLine?: number;
  readonly endLine?: number;
}

/** A region inside a declaration that a stop went into, and how many times. */
export interface Arm {
  /** Where in the declaration it sits: `for#0/body/if#0/then`. */
  readonly path: string;
  /** Its coordinate: `src/cart.ts#Cart/removeItem/for#0/body/if#0/then`. */
  readonly at: string;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly times: number;
}

/**
 * One stop on a route: a declaration, or modules evaluated one inside another.
 * `entered` counts the declaration's own region, so a stop the case came back
 * to from a callee without calling it again has entered it no times. `said` is
 * what the code said while the case was at the stop — a console line, an
 * announcement, what Eyes saw — in order; a folded stop says every pass's.
 * `time` is when it ran, where the story was stamped; a folded stop's is its
 * first pass's, with every pass's leg.
 */
export type Stop =
  | { readonly place: Place; readonly entered: number; readonly arms: readonly Arm[]; readonly said?: readonly string[]; readonly time?: Timing }
  | { readonly loaded: readonly string[]; readonly said?: readonly string[]; readonly time?: Timing };

/** The arms of one declaration on the route that the case never went into. */
export interface Untaken {
  readonly place: Place;
  readonly arms: readonly Omit<Arm, 'times'>[];
}

/** One case's route. */
export interface Route {
  /** The test file, relative to the checkout. */
  readonly file: string;
  readonly name: string;
  /** Where the code went between the last case and this one: hooks the runner ran outside the case. */
  readonly before: readonly Step<Stop>[];
  readonly route: readonly Step<Stop>[];
  /** What was said before the first step of each part, which no stop was there to hold. */
  readonly opening?: { readonly before?: readonly string[]; readonly route?: readonly string[] };
  /** Lines the recording did not keep; a route missing some of what was said says so. */
  readonly unnoted?: number;
  /** Every file the case went through, loaded or called, code-unit sorted. */
  readonly files: readonly string[];
  /** Files on the route the snapshot holds no matching regions for, so they are drawn as the file alone. */
  readonly unresolved: readonly string[];
  /** For each declaration the route stopped at, in the order first reached, the arms no visit went into; one with none is left out, and so is one in an unresolved file. */
  readonly untaken: readonly Untaken[];
  /** Visits the tape did not keep; a route that is missing its end says so. */
  readonly untaped: number;
  /** How many times another case's work ran in the middle of this one. */
  readonly interleaved: number;
  readonly stopped?: boolean;
  /** The project the case ran under, where its runner names one. */
  readonly project?: string;
  /** Whether a page the case ran in was gone before what it ran there was read. */
  readonly lost?: boolean;
  /**
   * How many page documents the case ran in, where it ran in more than one:
   * each says where the route moves into it, the refs it names are its own, and
   * what two of them did under one test line is in the order it reached the
   * runner, not the order it ran.
   */
  readonly documents?: number;
  /** When its steps ran, where it was stamped: only a live head's is. */
  readonly extent?: Extent;
}

/** One reading on disk, as a listing names it. */
export interface StoryEntry {
  readonly path: string;
  readonly file: string;
  readonly name: string;
  /** The project the case ran under, where its runner names one. */
  readonly project?: string;
  readonly visits: number;
  /** When the reading was written, in milliseconds since the epoch. */
  readonly written?: number;
  /** The recorded cycle that wrote this reading, where the writer named it. */
  readonly storyRun?: string;
  /** The writer may have discarded earlier readings of this case. */
  readonly retentionReached?: true;
  /** What the run called it: the value of `VARIANCE_AUTHORITY_STORY` when it was not `1`. */
  readonly label?: string;
  readonly stopped?: boolean;
  readonly lost?: boolean;
}
/** Every reading in this checkout, by test file, then case name, then project, then newest first. */
export function listStories(root: string): StoryEntry[] {
  const entries: StoryEntry[] = [];
  for (const directory of storyDirectories(root)) {
    if (!existsSync(directory)) continue;
    for (const readings of stories.readingGroups(readdirSync(directory)).values()) {
      const retentionReached = readings.length >= stories.READINGS;
      for (const { name, reading } of readings) {
        const path = join(directory, name);
        const story = stories.storyHeader(path);
        entries.push({
          path,
          file: inCheckout(root, story.file),
          name: story.name,
          ...(story.project === undefined ? {} : { project: story.project }),
          visits: story.visits,
          ...(reading.written === undefined ? {} : { written: reading.written }),
          ...(reading.storyRun === undefined ? {} : { storyRun: reading.storyRun }),
          ...(retentionReached ? { retentionReached: true } : {}),
          ...(reading.label === undefined ? {} : { label: reading.label }),
          ...(story.stopped === undefined ? {} : { stopped: story.stopped }),
          ...(story.lost === undefined ? {} : { lost: story.lost }),
        });
      }
    }
  }
  return entries.sort((left, right) =>
    codeUnitOrder(left.file, right.file)
    || codeUnitOrder(left.name, right.name)
    || codeUnitOrder(left.project ?? '', right.project ?? '')
    || (right.written ?? 0) - (left.written ?? 0)
    || codeUnitOrder(left.path, right.path));
}

/** Every region a module holds by ordinal, for each row of `story`, where the snapshot beside it holds them. */
export function regionsOfStory(
  path: string,
  story: ReturnType<typeof stories.decodeStory>,
): { readonly files: readonly string[]; readonly regions: readonly (readonly Region[] | undefined)[] } {
  const files = story.rows.map(([id]) => moduleIds.pathOf(id));
  const snapshot = recordOfStories(dirname(path));
  const regions = existsSync(snapshot)
    ? askCoverageFile(snapshot, (view) => story.rows.map(([id, count]) => regionsOf(view, id, count)))
    : story.rows.map(() => undefined);
  return { files, regions };
}

/**
 * How a route is drawn. `said` draws, unfolded, the stops something was said at, then each other place visited once:
 * what each place said, files, `unresolved` and `untaken` are the full drawing's, but no stop counts its entries,
 * draws its arms or is timed. It costs the notes and one pass over the visits, not a stop per visit and the fold.
 */
interface RouteDrawing {
  readonly said?: true;
}

/** The route in the story at `path`, named through the record it was taped beside. */
export function readRoute(root: string, path: string, drawing: RouteDrawing = {}): Route {
  const story = stories.decodeStory(readFileSync(path));
  const { files, regions } = regionsOfStory(path, story);
  return drawRoute(root, story, files, regions, drawing);
}

/**
 * The route of a story that came off the wire rather than off disk: a live
 * head's, told to a watcher with no record beside it. `regionsOf` names each
 * row's regions by ordinal, from the module id and the count the story
 * recorded, or leaves the row unresolved.
 */
export function drawToldRoute(
  bytes: Uint8Array,
  regionsOf: (id: string, count: number) => readonly Region[] | undefined,
): Route {
  const story = stories.decodeStory(bytes);
  return drawRoute('', story, story.rows.map(([id]) => moduleIds.pathOf(id)), story.rows.map(([id, count]) => regionsOf(id, count)));
}

/** The module ids a told story went through, so a reader knows which to name before it draws the route. */
export function toldModules(bytes: Uint8Array): readonly string[] {
  return stories.decodeStory(bytes).rows.map(([id]) => id);
}

/** A region as the snapshot holds it, by ordinal. */
export interface Region {
  readonly kind: BlockKind;
  readonly name: string;
  /** The structure inside the declaration: `entry` or `module` on the declaration's own region. */
  readonly path: string;
  /** The ordinal of the region around it, as the record holds it; absent on the module's own. */
  readonly owner?: number;
  readonly startLine?: number;
  readonly endLine?: number;
}

/** The route of a decoded story whose rows are `files`, each module's regions by ordinal where known. */
export function drawRoute(
  root: string,
  story: ReturnType<typeof stories.decodeStory>,
  files: readonly string[],
  regions: readonly (readonly Region[] | undefined)[],
  drawing: RouteDrawing = {},
): Route {
  const bases: number[] = [];
  let total = 0;
  for (const [, count] of story.rows) {
    bases.push(total);
    total += count;
  }
  const shown = files.map((file) => inCheckout(root, file));
  const declarations = regions.map((own, row) => (own === undefined ? undefined : placesOf(shown[row]!, own)));
  const seen = new Set<string>();
  const unresolved = new Set<string>();
  const taken = new Set<number>();
  // Each declaration stopped at, by key, with the row its regions are in.
  const placed = new Map<string, { place: Place; row: number }>();
  // Where a visit's index sits, and what visiting it took: its file seen, its region taken, its declaration placed.
  const rowOf = (index: number): number => {
    let row = bases.length - 1;
    while (bases[row]! > index) row -= 1;
    return row;
  };
  const visit = (index: number, row: number, evaluating: boolean): Place | undefined => {
    taken.add(index);
    const file = shown[row]!;
    seen.add(file);
    if (evaluating) return undefined;
    const own = regions[row];
    if (own === undefined) {
      unresolved.add(file);
      return { file, name: '', kind: 'module', at: file };
    }
    const place = declarations[row]!.places[index - bases[row]!]!;
    if (!placed.has(place.at)) placed.set(place.at, { place, row });
    return place;
  };

  const stopsOf = (visits: Int32Array, notes: readonly (readonly [number, string])[], opening: string[]): { readonly stops: readonly Stop[]; readonly firsts: readonly number[] } => {
    const stops: Stop[] = [];
    // The visit each stop opened with.
    const firsts: number[] = [];
    let last = '';
    // The stop being added to, and its arms by path; a stop once left is never reopened.
    let open: { place: Place; entered: number; arms: Arm[] } | undefined;
    let paths = new Map<string, { times: number }>();
    let note = 0;
    // What was said after `visited` visits goes on the stop the last of them is on.
    const hear = (visited: number): void => {
      for (; note < notes.length && notes[note]![0] <= visited; note += 1) {
        const at = stops.at(-1) as { said?: string[] } | undefined;
        if (at === undefined) opening.push(notes[note]![1]);
        else (at.said ??= []).push(notes[note]![1]);
      }
    };
    let visited = 0;
    for (const entry of visits) {
      hear(visited);
      visited += 1;
      const index = entry & 0x7fffffff;
      const row = rowOf(index);
      const file = shown[row]!;
      const place = visit(index, row, (entry & stories.EVALUATING) !== 0);
      if (place === undefined) {
        const loading = stops.at(-1);
        if (loading !== undefined && 'loaded' in loading && last === '\0loaded') {
          if (!loading.loaded.includes(file)) (loading.loaded as string[]).push(file);
        } else {
          firsts.push(visited - 1);
          stops.push({ loaded: [file] });
        }
        open = undefined;
        last = '\0loaded';
        continue;
      }
      const ordinal = index - bases[row]!;
      const region = regions[row]?.[ordinal];
      const key = place.at;
      if (key !== last || open === undefined) {
        open = { place, entered: 0, arms: [] };
        paths = new Map();
        firsts.push(visited - 1);
        stops.push(open);
      }
      last = key;
      if (region === undefined || region.path === 'entry' || region.path === 'module') open.entered += 1;
      else {
        const arm = paths.get(region.path);
        if (arm !== undefined) arm.times += 1;
        else {
          const entered = {
            path: region.path,
            at: declarations[row]!.at[ordinal]!,
            ...(region.startLine === undefined ? {} : { startLine: region.startLine, endLine: region.endLine }),
            times: 1,
          };
          paths.set(region.path, entered);
          open.arms.push(entered);
        }
      }
    }
    hear(Infinity);
    return { stops, firsts };
  };
  const keyOf = (stop: Stop): string => ('loaded' in stop ? `\0${stop.loaded.join('\0')}` : stop.place.at);
  const opening = { before: [] as string[], route: [] as string[] };
  const pages = new Set((story.parts ?? []).flatMap(([, , , document]) => (document === 0 ? [] : [document]))).size;
  const documents = pages > 1 ? pages : undefined;
  const said = drawing.said === true;
  const drawn: typeof stopsOf = said ? (visits, notes, opening) => saidStops(visits, notes, opening, total, rowOf, visit, (row) => shown[row]!) : stopsOf;
  const fold = (tokens: readonly Stop[]): Step<Stop>[] => (said ? tokens.map((token) => ({ token })) : foldSteps(tokens, keyOf, added));
  const before = fold(drawn(story.before, heard(story.beforeNotes, story.beforeLines), opening.before).stops);
  const { stops, firsts } = drawn(story.visits, heard(story.notes, story.lines, documents === undefined ? [] : story.parts), opening.route);
  const route = fold(said ? stops : timeStops(stops, firsts, story));
  const extent = extentOf(story);

  const untaken: Untaken[] = [];
  for (const { place, row } of placed.values()) {
    const arms: Omit<Arm, 'times'>[] = [];
    const { places, at } = declarations[row]!;
    regions[row]!.forEach((region, ordinal) => {
      if (places[ordinal]!.at !== place.at || region.path === 'entry' || region.path === 'module') return;
      if (taken.has(bases[row]! + ordinal)) return;
      // An arm's regions come after the arm, so the one around it is already listed.
      if (arms.some((arm) => region.path.startsWith(`${arm.path}/`))) return;
      arms.push({
        path: region.path,
        at: at[ordinal]!,
        ...(region.startLine === undefined ? {} : { startLine: region.startLine, endLine: region.endLine }),
      });
    });
    if (arms.length > 0) untaken.push({ place, arms });
  }

  return {
    file: inCheckout(root, story.file),
    name: story.name,
    before,
    route,
    files: [...seen].sort(codeUnitOrder),
    unresolved: [...unresolved].sort(codeUnitOrder),
    untaken,
    ...(opening.before.length + opening.route.length === 0 ? {} : {
      opening: {
        ...(opening.before.length === 0 ? {} : { before: opening.before }),
        ...(opening.route.length === 0 ? {} : { route: opening.route }),
      },
    }),
    ...(story.unnoted === 0 ? {} : { unnoted: story.unnoted }),
    untaped: story.untaped,
    interleaved: story.interleaved,
    ...(story.stopped === undefined ? {} : { stopped: story.stopped }),
    ...(story.project === undefined ? {} : { project: story.project }),
    ...(story.lost === undefined ? {} : { lost: story.lost }),
    ...(documents === undefined ? {} : { documents }),
    ...(extent === undefined ? {} : { extent }),
  };
}

/**
 * What a route says at each place: the notes, each test line spelled as where
 * the case was, and each part as the realm the case moved into, in the order
 * they came in. A part placed where a line is comes after it: the runner cuts
 * the line, then drains what the statement did.
 */
function heard(
  notes: readonly (readonly [number, string])[],
  lines: readonly (readonly [number, number, number, 1?])[],
  parts: readonly (readonly [number, number, number, number])[] = [],
): (readonly [number, string])[] {
  const cuts = [
    ...lines.map(([at, line, said, hook]) => ({ at, said, text: cutText(line, hook === 1) })),
    ...parts.map(([at, said, , document]) => ({ at, said, text: document === 0 ? 'in the runner' : `in document ${document}` })),
  ].sort((left, right) => left.said - right.said || left.at - right.at);
  const all: (readonly [number, string])[] = [];
  let cut = 0;
  for (const [index, note] of notes.entries()) {
    for (; cut < cuts.length && cuts[cut]!.said <= index; cut += 1) all.push([cuts[cut]!.at, cuts[cut]!.text]);
    all.push(note);
  }
  for (; cut < cuts.length; cut += 1) all.push([cuts[cut]!.at, cuts[cut]!.text]);
  return all;
}

/** Two passes of one stop, as the one stop that stands for both. */
function added(kept: Stop, folded: Stop): Stop {
  const said = [...(kept.said ?? []), ...(folded.said ?? [])];
  const saying = said.length === 0 ? {} : { said };
  if ('loaded' in kept || 'loaded' in folded) return { ...kept, ...saying, ...addedTime(kept.time, folded.time) };
  const arms = new Map(kept.arms.map((arm) => [arm.path, arm]));
  for (const arm of folded.arms) {
    const known = arms.get(arm.path);
    arms.set(arm.path, known === undefined ? arm : { ...known, times: known.times + arm.times });
  }
  return { place: kept.place, entered: kept.entered + folded.entered, arms: [...arms.values()], ...saying, ...addedTime(kept.time, folded.time) };
}

/**
 * A module's regions by ordinal, from the snapshot row of the path and text
 * the story's row id names, holding the count of regions the story recorded.
 * An id that names no digest is matched on its path and count alone.
 */
function regionsOf(view: TestCoverageView, id: string, count: number): Region[] | undefined {
  const parts = moduleIds.ID.exec(id);
  const digest = parts === null ? undefined : digestOfSha256(parts[3]!);
  for (const row of findModules(view, parts?.[1] ?? id)) {
    if (digest !== undefined && view.string(view.moduleSource.at(row)) !== digest) continue;
    const first = view.moduleBlocks.at(row);
    const end = view.moduleBlocks.at(row + 1);
    if (end - first !== count) continue;
    const regions = Array.from<Region>({ length: count });
    for (let block = first; block < end; block += 1) {
      const start = view.blockStart.at(block);
      const owner = view.blockOwner.at(block);
      regions[view.blockOrdinal.at(block)] = {
        kind: BLOCK_KINDS[view.blockKind.at(block)]!,
        name: view.string(view.blockName.at(block)),
        path: view.string(view.blockPath.at(block)),
        ...(owner === NO_OWNER ? {} : { owner }),
        ...(start === NO_LINE ? {} : { startLine: start, endLine: view.blockEnd.at(block) }),
      };
    }
    if (regions.every((region) => region !== undefined)) return regions;
  }
  return undefined;
}

/** A module's regions placed, by ordinal: the declaration each belongs to, and its coordinate. */
export interface Placed {
  readonly places: readonly Place[];
  readonly at: readonly string[];
}

/** Each region's declaration, as {@link drawersOf} draws it. */
export function placesOf(file: string, regions: readonly Region[]): Placed {
  const at = coordinatesOf(file, regions);
  const places: Place[] = [];
  drawersOf(regions).forEach((drawer, ordinal) => {
    const region = regions[ordinal]!;
    places.push(drawer === ordinal
      ? {
        file,
        name: region.name,
        kind: region.kind,
        at: at[ordinal]!,
        ...(region.startLine === undefined ? {} : { startLine: region.startLine, endLine: region.endLine }),
      }
      : places[drawer]!);
  });
  return { places, at };
}

export function inCheckout(root: string, file: string): string {
  return isAbsolute(file) ? relative(root, file) : file;
}
