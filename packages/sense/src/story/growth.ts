// compass: variance-authority.reach.story
/**
 * The code whose work outgrew the list it was handed, read across stories: one
 * test hands a function three items and another twelve, and each story holds
 * both the length and every visit the call made.
 *
 * Nothing is fitted and nothing is judged. Tests hand a function few lengths,
 * mostly short ones, and a curve through those is steep by chance. So a call is
 * held against the worst visits for each item a shorter list made, and against
 * one for each, and what it made beyond that is the rank.
 */

import { readFileSync } from 'node:fs';
import { codeUnitOrder } from '@variance-authority/core/segment';
import storyTap from '../instrument/story-tap.cjs';
import { REFERENCE } from '../test-selection/grow-values-classes.js';
import { handedOf } from '../test-selection/grow-values-notes.js';
import moduleIds from '../test-selection/module-id.cjs';
import stories from './format.cjs';
import type { StoryEntry } from './read.js';
import { coordinatesOf } from './region-coordinates.js';
import { CALLBACK, functionAround, inCheckout, regionsOfStory, type KnownRegions, type Region } from './story-regions.js';

/** The most visits one call made to a region when the longest list it was handed had `length` items, and the test that made it. */
export interface CallAtLength {
  /** The parameter that list was, as the function names it. */
  readonly list: string;
  readonly length: number;
  readonly visits: number;
  readonly file: string;
  readonly test: string;
}

/** A function whose work outgrew its list, told by the region of it that made the most visits beyond. */
export interface Grown {
  /** The region's coordinate, `src/pairs.ts#pairs/for#0/body`. */
  readonly at: string;
  readonly file: string;
  /** The declaration the region is in. */
  readonly name: string;
  readonly startLine?: number;
  readonly endLine?: number;
  /** The visits `more` made beyond what `less` made for each item, or beyond one for each where `less` made fewer. */
  readonly beyond: number;
  /** The shorter list that made the most visits for each item. */
  readonly less: CallAtLength;
  readonly more: CallAtLength;
}

/** What the stories read hold between them about work and the length of the lists it was handed. */
export interface Growth {
  readonly stories: number;
  /** The stories that hold part of their test: the recording or its notes filled up, or a page was gone before it was read. */
  readonly partial: number;
  /** Files a story ran at a text the record beside it holds no functions for, so no call in them is read. */
  readonly unresolved: number;
  /** Files whose calls at an older text were left out: the newest story that ran a file says which text is compared. */
  readonly older: number;
  /** Functions a call handed a list that was not empty. */
  readonly handed: number;
  /** Those handed lists of two lengths or more, which is what a comparison takes. */
  readonly compared: number;
  /** One row a function, the most visits beyond its list first. */
  readonly grown: readonly Grown[];
}

/** One case's story, with the recorded regions of each module it went through. */
export interface StoryRead {
  readonly file: string;
  readonly name: string;
  readonly story: Pick<ReturnType<typeof stories.decodeStory>, 'rows' | 'visits' | 'notes' | 'untaped' | 'unnoted' | 'lost' | 'parts' | 'stamps'>;
  /** When the story was written, in milliseconds since the epoch. */
  readonly written?: number;
  readonly files: readonly string[];
  readonly regions: readonly (readonly Region[] | undefined)[];
}

/** The growth the stories in `entries` hold between them, each read and let go before the next. */
export function readGrowth(root: string, entries: readonly StoryEntry[]): Growth {
  const known: KnownRegions = new Map();
  const reads = function* (): Generator<StoryRead> {
    for (const entry of entries) {
      const story = stories.decodeStory(readFileSync(entry.path));
      const { files, regions } = regionsOfStory(entry.path, story, known);
      yield { file: entry.file, name: entry.name, story, ...(entry.written === undefined ? {} : { written: entry.written }), files: files.map((file) => inCheckout(root, file)), regions };
    }
  };
  return growthOf(reads());
}

/** A sort compares more often than it has items, whatever it is handed. */
const COMPARATOR = /(?:^|\/)(?:sort|toSorted)\.arg0(?:\/|$)/;
const LIST = /^Array\((\d+)\)$/;

/** A module's regions as calls are counted: the function each is charged to, where one is. */
interface Module {
  readonly at: readonly string[];
  readonly regions: readonly Region[];
  readonly home: readonly number[];
}

/** What one function was seen to do at one text of its file: a call at each length, and by region the visits of the call that made the most. */
interface Function {
  readonly file: string;
  readonly text: string;
  readonly lengths: Map<number, CallAtLength>;
  readonly regions: Map<string, { readonly region: Region; readonly calls: Map<number, CallAtLength> }>;
}

/** The growth between the calls `reads` hold. */
export function growthOf(reads: Iterable<StoryRead>): Growth {
  const modules = new Map<readonly Region[], Module>();
  const functions = new Map<string, Function>();
  // The text each file had in the newest story that ran it.
  const newest = new Map<string, { readonly text: string; readonly written: number }>();
  const unresolved = new Set<string>();
  let read = 0;
  let partial = 0;
  for (const { file, name: test, written = 0, story, files, regions } of reads) {
    read += 1;
    const cut = story.untaped > 0 || story.lost === true;
    const total = story.rows.reduce((sum, [, count]) => sum + count, 0);
    const home = new Int32Array(total).fill(-1);
    const from: (readonly [module: Module, ordinal: number, row: number] | undefined)[] = Array.from({ length: total });
    let base = 0;
    const texts = story.rows.map(([id, count], row) => {
      const [path, text] = [files[row]!, textOf(id)];
      if (written > (newest.get(path)?.written ?? -1)) newest.set(path, { text, written });
      const own = regions[row];
      if (own === undefined) unresolved.add(path);
      else {
        let module = modules.get(own);
        if (module === undefined) modules.set(own, module = moduleOf(path, own));
        module.home.forEach((within, ordinal) => {
          if (within !== -1) home[base + ordinal] = base + within;
          from[base + ordinal] = [module, ordinal, row];
        });
      }
      base += count;
      return text;
    });
    const handed = new Map<number, Pick<CallAtLength, 'list' | 'length'>>();
    let noted = 0;
    for (const [at, said] of story.notes) {
      // The two kinds share one room: what a guard passed is said as `returned`.
      if (said.startsWith('returned ')) noted += 1;
      if (!said.startsWith('handed ')) continue;
      noted += 1;
      const longest = longestOf(said);
      if (longest !== undefined) handed.set(at - 1, longest);
    }
    // `unnoted` counts values given back past their share too, and those lose no call: a story that lost a handed list kept all its room holds,
    // which is smaller for what a page or a running server told in parts.
    const room = story.parts === undefined && story.stamps === undefined ? storyTap.NOTE_LIMIT : storyTap.PART_NOTES;
    if (cut || (story.unnoted > 0 && noted >= room)) partial += 1;
    // A region is charged to one function, so one count for each region serves every call at once.
    const counts = new Int32Array(total);
    const open = new Map<number, { readonly call: CallAtLength; readonly touched: number[] }>();
    const close = (entry: number) => {
      const opened = open.get(entry);
      if (opened === undefined) return;
      open.delete(entry);
      const { call, touched } = opened;
      const [within, ordinal, row] = from[entry]!;
      const key = `${within.at[ordinal]!}\0${texts[row]!}`;
      let known = functions.get(key);
      if (known === undefined) functions.set(key, known = { file: files[row]!, text: texts[row]!, lengths: new Map(), regions: new Map() });
      if (!known.lengths.has(call.length)) known.lengths.set(call.length, call);
      for (const visited of touched) {
        const visits = counts[visited]!;
        counts[visited] = 0;
        const [module, own] = from[visited]!;
        let seen = known.regions.get(module.at[own]!);
        if (seen === undefined) known.regions.set(module.at[own]!, seen = { region: module.regions[own]!, calls: new Map() });
        if ((seen.calls.get(call.length)?.visits ?? 0) < visits) seen.calls.set(call.length, { ...call, visits });
      }
    };
    // The tape has no exits: a call runs until its function is entered again, or to the end.
    story.visits.forEach((visit, at) => {
      if ((visit & stories.EVALUATING) !== 0) return;
      const entry = home[visit]!;
      if (entry === -1) return;
      if (visit === entry) {
        close(entry);
        const list = handed.get(at);
        if (list !== undefined) open.set(entry, { call: { ...list, visits: 0, file, test }, touched: [] });
        return;
      }
      const opened = open.get(entry);
      if (opened === undefined) return;
      if (counts[visit] === 0) opened.touched.push(visit);
      counts[visit]! += 1;
    });
    // Where the tape was cut, the calls still open made more visits than it holds.
    if (!cut) for (const entry of open.keys()) close(entry);
  }
  const grown: Grown[] = [];
  const older = new Set<string>();
  let handed = 0;
  let compared = 0;
  for (const { file, text, lengths, regions } of functions.values()) {
    if (newest.get(file)!.text !== text) {
      older.add(file);
      continue;
    }
    handed += 1;
    if (lengths.size < 2) continue;
    compared += 1;
    let most: Grown | undefined;
    for (const [at, { region: { name, startLine, endLine }, calls }] of regions) {
      // A call that never went into the region made no visits to it, which is what a longer one is held against.
      const beyond = beyondOf([...lengths].map(([length, call]) => calls.get(length) ?? call));
      if (beyond === undefined || beyond.beyond < (most?.beyond ?? 0) || (beyond.beyond === most?.beyond && codeUnitOrder(most.at, at) < 0)) continue;
      most = { at, file, name, ...(startLine === undefined ? {} : { startLine, endLine }), ...beyond };
    }
    if (most !== undefined) grown.push(most);
  }
  grown.sort((one, other) => other.beyond - one.beyond || codeUnitOrder(one.at, other.at));
  return { stories: read, partial, unresolved: unresolved.size, older: older.size, handed, compared, grown };
}

/** The digest of the text a story's row ran, or nothing where its id names none. */
function textOf(id: string): string {
  return moduleIds.ID.exec(id)?.[3] ?? '';
}

/** The longest list a `handed` note shows, and the parameter it was; none where every list was empty or there was none. */
function longestOf(said: string): Pick<CallAtLength, 'list' | 'length'> | undefined {
  let longest: Pick<CallAtLength, 'list' | 'length'> | undefined;
  for (const [list, value] of handedOf(said)) {
    const length = Number(LIST.exec(REFERENCE.exec(value)?.[2] ?? '')?.[1] ?? 0);
    if (length > (longest?.length ?? 0)) longest = { list, length };
  }
  return longest;
}

/** The call that made the most visits beyond the worst a shorter list made for each item, or beyond one for each: going once over a list is no growth, however few of a shorter one's items got there. */
function beyondOf(calls: readonly CallAtLength[]): Pick<Grown, 'beyond' | 'less' | 'more'> | undefined {
  const [first, ...longer] = [...calls].sort((one, other) => one.length - other.length);
  let less = first!;
  let most: Pick<Grown, 'beyond' | 'less' | 'more'> | undefined;
  for (const more of longer) {
    const beyond = Math.round(more.visits - more.length * Math.max(1, less.visits / less.length));
    if (beyond > (most?.beyond ?? 0)) most = { beyond, less, more };
    if (more.visits / more.length > less.visits / less.length) less = more;
  }
  return most;
}

/** A module's regions, each charged to the function it is in; a callback's to the function it is written in, and a comparator's to none. */
function moduleOf(file: string, regions: readonly Region[]): Module {
  const isEntry = (each: number) => regions[each]!.path === 'entry';
  const home = regions.map(({ name }, ordinal) => {
    if (COMPARATOR.test(name)) return -1;
    let within = functionAround(regions, ordinal);
    while (isEntry(within) && CALLBACK.test(regions[within]!.name)) {
      const { owner } = regions[within]!;
      const outer = owner === undefined ? within : functionAround(regions, owner);
      // A callback the module itself hands over is in no function, and is its own.
      if (!isEntry(outer)) break;
      within = outer;
    }
    return isEntry(within) ? within : -1;
  });
  return { at: coordinatesOf(file, regions), regions, home };
}
