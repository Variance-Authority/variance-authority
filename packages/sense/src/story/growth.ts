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

import { codeUnitOrder } from '@variance-authority/core/segment';
import { arrayLengthOf } from '../test-selection/grow-values-classes.js';
import { handedOf } from '../test-selection/grow-values-notes.js';
import { readStoryHeader, reader, type NativeGrowthCalls, type Story } from './decode.js';
import type { StoryEntry } from './entries.js';
import { coordinatesOf, drawersOf } from './region-coordinates.js';
import { readSized, type Sized } from './sized.js';
import storyBytes from './story-bytes.cjs';
import { inCheckout, regionsOfStory, textOf, type KnownRegions, type Region } from './story-regions.js';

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
export interface Handed {
  readonly stories: number;
  /** The stories that lost some of what their test ran or said, so a call or a list can be missing from them. */
  readonly partial: number;
  /** Files whose newest text the record beside the stories holds no functions for, for one story or more, so the calls those made there are not read. */
  readonly unresolved: number;
  /** Files whose calls at an older text were left out: the newest story that ran a file says which text is compared. */
  readonly older: number;
  /** Calls handed more than a note holds: a longer list may be past the cut, so they are not read. */
  readonly clipped: number;
  /** Functions a call handed a list that was not empty. */
  readonly handed: number;
  /** Those handed lists of two lengths or more, which is what a comparison takes. */
  readonly compared: number;
  /** One row a function, the most visits beyond its list first. */
  readonly grown: readonly Grown[];
}

/** The growth the stories hold: against the lists their calls were handed, and against the sizes their tapes say. */
export interface Growth extends Handed {
  /** The families of stories handed no list, sized by their tapes; absent where no such family of two stories or more was read. */
  readonly sized?: Sized;
}

/** One case's story, with the recorded regions of each module it went through. */
export interface StoryRead {
  readonly file: string;
  readonly name: string;
  /** `lostSome`: whether the story lost some of what ran, as the addon judges every story. */
  readonly story: Pick<Story, 'rows' | 'notes' | 'arrayGrowth'> & { readonly lostSome: boolean };
  /** When the story was written, in milliseconds since the epoch. */
  readonly written?: number;
  readonly files: readonly string[];
  readonly regions: readonly (readonly Region[] | undefined)[];
  /**
   * The calls that began at `opens`, the tape positions of the entries a list was handed to: the addon's walk
   * (`native/src/story_walks.rs`), which charges each region's work to the function whose call it belongs to.
   */
  readonly calls: (opens: Uint32Array) => NativeGrowthCalls;
}

/** The growth the stories in `entries` hold between them, each read and let go before the next. */
export function readGrowth(root: string, entries: readonly StoryEntry[]): Growth {
  const known: KnownRegions = new Map();
  // A story whose calls were handed a list that was not empty is read by its lists; only the others are sized from their tape.
  const unhanded: boolean[] = [];
  const reads = function* (): Generator<StoryRead> {
    for (const entry of entries) {
      const story = readStoryHeader(entry.path);
      const { handed, clipped } = listsHanded(story.notes);
      unhanded.push(handed.size === 0 && clipped === 0 && (story.arrayGrowth?.length ?? 0) === 0);
      const { files, regions } = regionsOfStory(entry.path, story, known);
      const calls = (opens: Uint32Array) => reader('storyGrowth')(entry.path, opens);
      yield {
        file: entry.file, name: entry.name, story: { ...story, lostSome: story.growthPartial ?? story.lostSome },
        ...(entry.written === undefined ? {} : { written: entry.written }), files: files.map((file) => inCheckout(root, file)), regions, calls,
      };
    }
  };
  const handed = growthOf(reads());
  // Every story's rounds are timed; only those of calls handed no list are sized from their tape.
  const sized = readSized(root, entries, unhanded);
  const families = sized.sized + Object.values(sized.unsized).reduce((sum, count) => sum + count, 0);
  return families === 0 && sized.hidden.length === 0 ? handed : { ...handed, sized };
}

/** A module's regions as calls are counted, with the coordinate of each. */
interface Module {
  readonly at: readonly string[];
  readonly regions: readonly Region[];
  drawers?: readonly number[];
}

/** What one function was seen to do at one text of its file: a call at each length, and by region the visits of the call that made the most. */
interface Function {
  readonly file: string;
  readonly text: string;
  readonly lengths: Map<number, CallAtLength>;
  readonly taped: Set<number>;
  readonly regions: Map<string, { readonly region: Region; readonly direct: boolean; readonly calls: Map<number, CallAtLength> }>;
}

/** The lists a story's calls were handed, by the call each opened, and how many notes were cut short and say no list whole. */
function listsHanded(notes: Story['notes']): { readonly handed: Map<number, Pick<CallAtLength, 'list' | 'length'>>; readonly clipped: number } {
  const handed = new Map<number, Pick<CallAtLength, 'list' | 'length'>>();
  let clipped = 0;
  for (const [at, said] of notes) {
    if (!said.startsWith('handed ')) continue;
    if (said.endsWith('…')) {
      clipped += 1;
      continue;
    }
    const longest = longestOf(said);
    if (longest !== undefined) handed.set(at - 1, longest);
  }
  return { handed, clipped };
}

interface Sample {
  readonly row: number;
  readonly entry: number;
  readonly recorded?: true;
  readonly handed: Pick<CallAtLength, 'list' | 'length'>;
  readonly regions: Iterable<readonly [row: number, ordinal: number, visits: number]>;
}

/** The growth between the calls `reads` hold. */
export function growthOf(reads: Iterable<StoryRead>): Handed {
  const modules = new Map<readonly Region[], Module>();
  const functions = new Map<string, Function>();
  // The texts stories ran each file at: when last, and whether the record holds their functions.
  const texts = new Map<string, Map<string, { written: number; held: boolean }>>();
  let read = 0;
  let partial = 0;
  let clipped = 0;
  const functionAt = (at: string, file: string, text: string): Function => {
    const key = `${at}\0${text}`;
    let known = functions.get(key);
    if (known === undefined) functions.set(key, known = { file, text, lengths: new Map(), taped: new Set(), regions: new Map() });
    return known;
  };
  for (const { file, name: test, written = 0, story, files, regions, calls } of reads) {
    read += 1;
    if (story.lostSome) partial += 1;
    const ran = story.rows.map(([id], row) => {
      const [path, text] = [files[row]!, textOf(id)];
      const own = regions[row];
      const known = texts.get(path) ?? texts.set(path, new Map()).get(path)!;
      const last = known.get(text);
      known.set(text, { written: Math.max(written, last?.written ?? 0), held: own !== undefined && last?.held !== false });
      return text;
    });
    const moduleOf = (row: number): Module => {
      const own = regions[row]!;
      let module = modules.get(own);
      if (module === undefined) modules.set(own, module = { at: coordinatesOf(files[row]!, own), regions: own });
      return module;
    };
    const { handed, clipped: cut } = listsHanded(story.notes);
    clipped += cut;
    const directReads = new Set<string>();
    const arrayKey = (row: number, entry: number, { list, length }: Sample['handed']) => `${row}:${entry}:${length}:${list}`;
    const observe = (sample: Sample): void => {
      const { row, entry } = sample;
      if (regions[row]?.[entry] === undefined || sample.handed.length <= 0) return;
      const known = functionAt(moduleOf(row).at[entry]!, files[row]!, ran[row]!);
      const list = { ...sample.handed, visits: 0, file, test };
      if (!known.lengths.has(list.length)) known.lengths.set(list.length, list);
      if (!sample.recorded) known.taped.add(list.length);
      const recordedDirect = directReads.has(arrayKey(row, entry, sample.handed));
      for (const [ownRow, own, visits] of sample.regions) {
        if (regions[ownRow]?.[own] === undefined) continue;
        const module = moduleOf(ownRow);
        const direct = ownRow === row && (module.drawers ??= drawersOf(module.regions))[own] === entry;
        if (!sample.recorded && recordedDirect && direct) continue;
        let seen = known.regions.get(module.at[own]!);
        if (seen === undefined) {
          known.regions.set(module.at[own]!, seen = { region: module.regions[own]!, direct, calls: new Map() });
        }
        if ((seen.calls.get(list.length)?.visits ?? 0) < visits) seen.calls.set(list.length, { ...list, visits });
      }
    };
    if (story.arrayGrowth !== undefined) {
      let total = 0;
      const bases = story.rows.map(([, count]) => {
        const base = total;
        total += count;
        return base;
      });
      const position = (region: number): readonly [number, number] => {
        const row = storyBytes.rowAt(bases, region);
        return [row, region - bases[row]!];
      };
      for (const point of story.arrayGrowth) {
        const [row, entry] = position(point.entry);
        const list = { list: point.name, length: point.length };
        directReads.add(arrayKey(row, entry, list));
        observe({ row, entry, recorded: true, handed: list, regions: point.regions.map(([region, visits]) => [...position(region), visits]) });
      }
    }
    if (handed.size > 0) {
      const opens = Uint32Array.from(handed.keys()).sort();
      const walked = calls(opens);
      let from = 0;
      for (const [call, open] of walked.open.entries()) {
        const observations: [number, number, number][] = [];
        for (let at = from; at < walked.ends[call]!; at += 1) observations.push([walked.row[at]!, walked.ordinal[at]!, walked.visits[at]!]);
        observe({ row: walked.entryRow[call]!, entry: walked.entry[call]!, handed: handed.get(opens[open]!)!, regions: observations });
        from = walked.ends[call]!;
      }
    }
  }
  const grown: Grown[] = [];
  const newest = new Map<string, string>();
  let older = 0;
  let unresolved = 0;
  for (const [file, known] of texts) {
    const [text, { held }] = [...known].sort(([, one], [, other]) => other.written - one.written)[0]!;
    newest.set(file, text);
    if (known.size > 1) older += 1;
    if (!held) unresolved += 1;
  }
  let handed = 0;
  let compared = 0;
  for (const { file, text, lengths, taped, regions } of functions.values()) {
    if (newest.get(file) !== text) continue;
    handed += 1;
    if (lengths.size < 2) continue;
    compared += 1;
    let most: Grown | undefined;
    for (const [at, { region: { name, startLine, endLine }, direct, calls }] of regions) {
      // A call that never went into the region made no visits to it, which is what a longer one is held against.
      // Only the route places work from callbacks under their enclosing calls.
      const observed = [...lengths].filter(([length]) => direct || taped.has(length));
      if (observed.length < 2) continue;
      const beyond = beyondOf(observed.map(([length, call]) => calls.get(length) ?? call));
      if (beyond === undefined || beyond.beyond < (most?.beyond ?? 0) || (beyond.beyond === most?.beyond && codeUnitOrder(most.at, at) < 0)) continue;
      most = { at, file, name, ...(startLine === undefined ? {} : { startLine, endLine }), ...beyond };
    }
    if (most !== undefined) grown.push(most);
  }
  grown.sort((one, other) => other.beyond - one.beyond || codeUnitOrder(one.at, other.at));
  return { stories: read, partial, unresolved, older, clipped, handed, compared, grown };
}

/** The longest list a `handed` note shows, and the parameter it was; none where every list was empty or there was none. */
function longestOf(said: string): Pick<CallAtLength, 'list' | 'length'> | undefined {
  let longest: Pick<CallAtLength, 'list' | 'length'> | undefined;
  for (const [list, value] of handedOf(said)) {
    const length = arrayLengthOf(value) ?? 0;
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
