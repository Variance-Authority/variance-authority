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
import { nearestOwning } from '../instrument/spliced.js';
import stories from './format.cjs';
import type { StoryEntry } from './read.js';
import { coordinatesOf } from './region-coordinates.js';
import { inCheckout, regionsOfStory, type KnownRegions, type Region } from './story-regions.js';

/** The most visits one call made to a region when the longest list it was handed had `length` items, and the test that made it. */
export interface CallAtLength {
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
  /** The stories that hold part of their test: the recording filled up, or values went unnoted. */
  readonly partial: number;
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
  readonly story: Pick<ReturnType<typeof stories.decodeStory>, 'rows' | 'visits' | 'notes' | 'untaped' | 'unnoted'>;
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
      yield { file: entry.file, name: entry.name, story, files: files.map((file) => inCheckout(root, file)), regions };
    }
  };
  return growthOf(reads());
}

/** A function written in the call itself is work of the function around it. */
const CALLBACK = /\.arg\d+$/;
/** A sort compares more often than it has items, whatever it is handed. */
const COMPARATOR = /(?:^|\/)(?:sort|toSorted)\.arg0(?:\/|$)/;
const LIST = /=ref\d+ Array\((\d+)\)/g;

/** A module's regions as calls are counted: the function each is charged to, where one is. */
interface Module {
  readonly at: readonly string[];
  readonly regions: readonly Region[];
  readonly home: readonly number[];
}

/** What one function was seen to do: by region, the call that made the most visits at each length. */
interface Function {
  readonly lengths: Set<number>;
  readonly regions: Map<string, { readonly module: Module; readonly ordinal: number; readonly calls: Map<number, CallAtLength> }>;
}

/** The growth between the calls `reads` hold. */
export function growthOf(reads: Iterable<StoryRead>): Growth {
  const modules = new Map<readonly Region[], Module>();
  const functions = new Map<string, Function>();
  let read = 0;
  let partial = 0;
  for (const { file, name: test, story, files, regions } of reads) {
    read += 1;
    if (story.untaped > 0 || story.unnoted > 0) partial += 1;
    const total = story.rows.reduce((sum, [, count]) => sum + count, 0);
    const home = new Int32Array(total).fill(-1);
    const from: (readonly [Module, number] | undefined)[] = Array.from({ length: total });
    let base = 0;
    story.rows.forEach(([, count], row) => {
      const own = regions[row];
      if (own !== undefined) {
        let module = modules.get(own);
        if (module === undefined) modules.set(own, module = moduleOf(files[row]!, own));
        module.home.forEach((within, ordinal) => {
          if (within !== -1) home[base + ordinal] = base + within;
          from[base + ordinal] = [module, ordinal];
        });
      }
      base += count;
    });
    const handed = new Map<number, number>();
    for (const [at, said] of story.notes) {
      if (!said.startsWith('handed ')) continue;
      let longest = 0;
      for (const [, length] of said.matchAll(LIST)) longest = Math.max(longest, Number(length));
      if (longest > 0) handed.set(at - 1, longest);
    }
    // A region is charged to one function, so one count for each region serves every call at once.
    const counts = new Int32Array(total);
    const open = new Map<number, { readonly length: number; readonly touched: number[] }>();
    const close = (entry: number) => {
      const call = open.get(entry);
      if (call === undefined) return;
      open.delete(entry);
      const [within, ordinal] = from[entry]!;
      const key = within.at[ordinal]!;
      let known = functions.get(key);
      if (known === undefined) functions.set(key, known = { lengths: new Set(), regions: new Map() });
      known.lengths.add(call.length);
      for (const region of call.touched) {
        const visits = counts[region]!;
        counts[region] = 0;
        const [module, own] = from[region]!;
        let seen = known.regions.get(module.at[own]!);
        if (seen === undefined) known.regions.set(module.at[own]!, seen = { module, ordinal: own, calls: new Map() });
        if ((seen.calls.get(call.length)?.visits ?? 0) < visits) seen.calls.set(call.length, { length: call.length, visits, file, test });
      }
    };
    // The tape has no exits: a call runs until its function is entered again, or to the end.
    story.visits.forEach((visit, at) => {
      if ((visit & stories.EVALUATING) !== 0) return;
      const entry = home[visit]!;
      if (entry === -1) return;
      if (visit === entry) {
        close(entry);
        const length = handed.get(at);
        if (length !== undefined) open.set(entry, { length, touched: [] });
        return;
      }
      const call = open.get(entry);
      if (call === undefined) return;
      if (counts[visit] === 0) call.touched.push(visit);
      counts[visit]! += 1;
    });
    for (const entry of open.keys()) close(entry);
  }
  const grown: Grown[] = [];
  let compared = 0;
  for (const { lengths, regions } of functions.values()) {
    if (lengths.size < 2) continue;
    compared += 1;
    let most: Grown | undefined;
    for (const [at, { module, ordinal, calls }] of regions) {
      const beyond = beyondOf(calls);
      if (beyond === undefined || beyond.beyond < (most?.beyond ?? 0) || (beyond.beyond === most?.beyond && codeUnitOrder(most.at, at) < 0)) continue;
      const { name, startLine, endLine } = module.regions[ordinal]!;
      most = { at, file: at.slice(0, at.indexOf('#')), name, ...(startLine === undefined ? {} : { startLine, endLine }), ...beyond };
    }
    if (most !== undefined) grown.push(most);
  }
  grown.sort((one, other) => other.beyond - one.beyond || codeUnitOrder(one.at, other.at));
  return { stories: read, partial, handed: functions.size, compared, grown };
}

/** The call that made the most visits beyond the worst a shorter list made for each item, or beyond one for each: going once over a list is no growth, however few of a shorter one's items got there. */
function beyondOf(calls: ReadonlyMap<number, CallAtLength>): Pick<Grown, 'beyond' | 'less' | 'more'> | undefined {
  const [first, ...longer] = [...calls.values()].sort((one, other) => one.length - other.length);
  let less = first!;
  let most: Pick<Grown, 'beyond' | 'less' | 'more'> | undefined;
  for (const more of longer) {
    const beyond = Math.round(more.visits - more.length * Math.max(1, less.visits / less.length));
    if (beyond > (most?.beyond ?? 0)) most = { beyond, less, more };
    if (more.visits / more.length > less.visits / less.length) less = more;
  }
  return most;
}

function moduleOf(file: string, regions: readonly Region[]): Module {
  const isEntry = (each: number) => regions[each]!.path === 'entry';
  const around = (each: number) => regions[each]!.owner;
  const home = regions.map(({ name }, ordinal) => {
    if (COMPARATOR.test(name)) return -1;
    let within = nearestOwning(ordinal, isEntry, around);
    while (isEntry(within) && CALLBACK.test(regions[within]!.name)) {
      const owner = around(within);
      const outer = owner === undefined ? within : nearestOwning(owner, isEntry, around);
      // A callback the module itself hands over is in no function, and is its own.
      if (!isEntry(outer)) break;
      within = outer;
    }
    return isEntry(within) ? within : -1;
  });
  return { at: coordinatesOf(file, regions), regions, home };
}
