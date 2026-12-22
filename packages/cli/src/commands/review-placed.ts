// compass: variance-authority/runtime/attention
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
import { placeInTexts, type LineRange, type Placement } from '@variance-authority/sense/change';
import type { ExecutionIndex } from '@variance-authority/sense/execution';
import type { LeftOutLines } from '@variance-authority/sense/grow-area';

/** The changed files whose record ran another text than the tree's, each with the way from one to the other. */
export type Drifted = ReadonlyMap<string, Placement>;

/** The files of `now` that `record` ran as another text than the tree holds. A file the record holds no row for is not one. */
export async function driftedIn(record: string, root: string, now: ReadonlyMap<string, readonly LineRange[]>): Promise<Drifted> {
  const texts = new Map<string, string>();
  for (const file of now.keys()) {
    const text = await readFile(resolve(root, file), 'utf8').catch(() => undefined);
    if (text !== undefined) texts.set(file, text);
  }
  return new Map([...placeInTexts(record, root, texts)].filter(([, placement]) => placement.frame !== 'recorded'));
}

/**
 * What the case index is asked for each changed file: its changed lines, or the
 * whole file, spelled as no line, when those are not the record's numbers.
 */
export function askedOf(now: ReadonlyMap<string, readonly LineRange[]>, drifted: Drifted): ReadonlyMap<string, readonly LineRange[]> {
  return new Map([...now].map(([file, ranges]) => [file, drifted.has(file) ? [] : ranges]));
}

/** `index` with each drifted file's regions at the tree's lines. A region the tree no longer holds a line of, or whose place is not known, is left out. */
export function placedIndex(index: ExecutionIndex, drifted: Drifted): ExecutionIndex {
  if (drifted.size === 0) return index;
  return {
    ...index,
    modules: index.modules.map((module) => {
      const placement = drifted.get(module.file);
      if (placement === undefined) return module;
      return { ...module, blocks: module.blocks.flatMap((block) => {
        const now = placement.place(block);
        return now === undefined ? [] : [{ ...block, ...now.lines }];
      }) };
    }),
  };
}

/** The functions a comment leaves out of the recording, placed as {@link placedIndex} places regions. */
export function placedLeftOut(leftOut: ReadonlyMap<string, LeftOutLines['functions']>, drifted: Drifted): ReadonlyMap<string, LeftOutLines['functions']> {
  return new Map([...leftOut].map(([file, functions]) => {
    const placement = drifted.get(file);
    return [file, placement === undefined ? functions : functions.flatMap(([startLine, endLine]): LeftOutLines['functions'] => {
      const now = placement.place({ startLine, endLine })?.lines;
      return now === undefined ? [] : [[now.startLine, now.endLine]];
    })];
  }));
}

/** What a review leaves open for the files whose recorded text could not be found, so none of their regions has a place in the tree. */
export function unplacedNote(drifted: Drifted): string | undefined {
  const stale = [...drifted].filter(([, placement]) => placement.frame === 'stale');
  if (stale.length === 0) return undefined;
  const [file, { at }] = stale[0]!;
  const which = stale.length === 1 ? `\`${file}\` is` : `\`${file}\` and ${stale.length - 1} more changed ${stale.length === 2 ? 'file' : 'files'} are`;
  return `${which} not the text the record's lines are numbered in, and that text could not be found, so none of the regions it recorded there is named.${
    at === undefined ? '' : ` The record was made at \`${at.slice(0, 12)}\`: fetch that commit if this clone lacks it.`}`;
}
