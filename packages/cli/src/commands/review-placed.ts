// compass: variance-authority.reach
/**
 * A record's regions placed at the tree's lines, for a review of a change the
 * record was cut before.
 *
 * The change is written in the tree's line numbers and the record in those of
 * the text its tests ran over. Laid over each other as numbers, a line written
 * above a function reads as a line written in whichever function stood there
 * before. So each changed file is framed against its record first, and its
 * regions are carried to where they stand in the tree.
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { casesCutApart } from '@variance-authority/sense/cases';
import { placeInTexts, type LineRange, type Placement } from '@variance-authority/sense/change';
import type { ExecutionIndex } from '@variance-authority/sense/execution';
import type { LeftOutLines } from '@variance-authority/sense/grow-area';
import { carriedLines } from './left-out.js';

/** The way from the record's lines of one file to the tree's, or why there is none. */
export interface Drift {
  readonly place: Placement['place'];
  readonly unplaced?: string;
}

/** The changed files whose case index does not stand at the tree's lines, each with the way there. */
export type Drifted = ReadonlyMap<string, Drift>;

/**
 * The files of `now` whose regions in `index`, the case index read from
 * `record`, are not at the tree's lines. The record's snapshot names the text
 * it was cut from and the index names none, so the snapshot's text places the
 * index only where both were cut alike ({@link casesCutApart}). A file the
 * record holds no row for is not one.
 */
export async function driftedIn(record: string, root: string, now: ReadonlyMap<string, readonly LineRange[]>, index: ExecutionIndex): Promise<Drifted> {
  const texts = new Map<string, string>();
  for (const file of now.keys()) {
    const text = await readFile(resolve(root, file), 'utf8').catch(() => undefined);
    if (text !== undefined) texts.set(file, text);
  }
  const apart = casesCutApart(record, index.modules.filter((module) => texts.has(module.file)));
  return new Map([...placeInTexts(record, root, texts)].flatMap(([file, { frame, at, place }]): [string, Drift][] => {
    if (apart.has(file)) return [[file, { place: () => undefined, unplaced: "the record's cases were cut from another text than its rows" }]];
    if (frame === 'recorded') return [];
    if (frame === 'mapped') return [[file, { place }]];
    const made = at === undefined ? '' : ` (the record was made at \`${at.slice(0, 12)}\`: fetch that commit if this clone lacks it)`;
    return [[file, { place, unplaced: `the text the record's lines are numbered in could not be found${made}` }]];
  }));
}

/**
 * What the case index is asked for each changed file: its changed lines, or the
 * whole file, spelled as no line, when those are not the record's numbers.
 */
export function askedOf(now: ReadonlyMap<string, readonly LineRange[]>, drifted: Drifted): ReadonlyMap<string, readonly LineRange[]> {
  return new Map([...now].map(([file, ranges]) => [file, drifted.has(file) ? [] : ranges]));
}

/**
 * `index` with each drifted file's regions at the tree's lines. A region is
 * left out when its place is not known, or when the change removed all its
 * lines and wrote none there; one written over in place stands at what replaced it.
 */
export function placedIndex(index: ExecutionIndex, drifted: Drifted): ExecutionIndex {
  if (drifted.size === 0) return index;
  return {
    ...index,
    modules: index.modules.map((module) => {
      const drift = drifted.get(module.file);
      if (drift === undefined) return module;
      return { ...module, blocks: module.blocks.flatMap((block) => {
        const now = drift.place(block);
        return now === undefined ? [] : [{ ...block, ...now.lines }];
      }) };
    }),
  };
}

/** The functions a comment leaves out of the recording, placed as {@link placedIndex} places regions. */
export function placedLeftOut(leftOut: ReadonlyMap<string, LeftOutLines['functions']>, drifted: Drifted): ReadonlyMap<string, LeftOutLines['functions']> {
  return new Map([...leftOut].map(([file, functions]) => [file, carriedLines(functions, drifted.get(file)?.place)]));
}

/** The changed files none of whose recorded regions has a place in the tree, and a sentence for each reason. */
export interface Unplaced {
  readonly files: readonly string[];
  readonly note: string;
}

/** What `drifted` leaves open, absent when every file has a way to the tree. */
export function unplacedIn(drifted: Drifted): Unplaced | undefined {
  const byReason = new Map<string, string[]>();
  for (const [file, { unplaced }] of drifted) {
    if (unplaced !== undefined) byReason.set(unplaced, [...(byReason.get(unplaced) ?? []), file]);
  }
  if (byReason.size === 0) return undefined;
  return {
    files: [...byReason.values()].flat(),
    note: [...byReason].map(([reason, [first, ...others]]) => `\`${first}\`${
      others.length === 0 ? '' : ` and ${others.length} more changed file${others.length === 1 ? '' : 's'}`}: ${reason}, so none of the regions recorded there is named.`).join(' '),
  };
}
