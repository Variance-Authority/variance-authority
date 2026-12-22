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
import { placeCases } from '@variance-authority/sense/cases';
import { placedModule, type LineRange } from '@variance-authority/sense/change';
import type { ExecutionIndex } from '@variance-authority/sense/execution';
import { leftOutOf, type LeftOutLines } from '@variance-authority/sense/grow-area';
import { readExecutionFor } from './execution-input.js';
import { carriedLines } from './left-out.js';

/** A record's answer for the changed files, in the record's lines and in the tree's. */
export interface PlacedRecord {
  /** The case index as the record numbers it. */
  readonly cases: ExecutionIndex;
  /** `cases` with the regions of each file `leftOut` names at the tree's lines, less those no lines there are known for. */
  readonly index: ExecutionIndex;
  /** The files whose record is not at the tree's lines, each with the functions a comment left out of its recording, at the tree's. */
  readonly leftOut: ReadonlyMap<string, LeftOutLines['functions']>;
  /** Those among them none of whose regions has a place in the tree, each with why. */
  readonly unplaced: ReadonlyMap<string, string>;
}

/**
 * The case index at `record` for the changed lines `now`, placed at the tree's
 * lines by the placement `covering --file` answers with ({@link placeCases}).
 * A file whose lines in the record are not the tree's is asked for whole,
 * spelled as no line, since `now` does not number it.
 */
export async function placedRecord(record: string, root: string, now: ReadonlyMap<string, readonly LineRange[]>): Promise<PlacedRecord> {
  const { index: atNow } = await readExecutionFor(record, now);
  const texts = new Map<string, string>();
  for (const { file } of atNow.modules) {
    if (!now.has(file)) continue;
    const text = await readFile(resolve(root, file), 'utf8').catch(() => undefined);
    if (text !== undefined) texts.set(file, text);
  }
  const drifted = new Map(texts.size === 0 ? [] : [...placeCases(record, root, texts, atNow.modules)]
    .filter(([, { frame, cutApart }]) => cutApart === true || frame !== 'recorded'));
  if (drifted.size === 0) return { cases: atNow, index: atNow, leftOut: new Map(), unplaced: new Map() };

  const unplaced = new Map<string, string>();
  for (const [file, { frame, at, cutApart }] of drifted) {
    if (cutApart === true) unplaced.set(file, "the record's cases were cut from another text than its rows");
    else if (frame !== 'mapped') {
      const made = at === undefined ? '' : ` (the record was made at \`${at.slice(0, 12)}\`: fetch that commit if this clone lacks it)`;
      unplaced.set(file, `the text the record's lines are numbered in could not be found${made}`);
    }
  }
  const { index: cases } = await readExecutionFor(record, new Map([...now].map(([file, ranges]) => [file, drifted.has(file) ? [] : ranges])));
  return {
    cases,
    index: {
      ...cases,
      modules: cases.modules.map((module) => {
        const placement = drifted.get(module.file);
        return placement === undefined ? module : placedModule(module, placement);
      }),
    },
    leftOut: new Map([...drifted].map(([file, { recorded, place }]) =>
      [file, carriedLines(recorded === undefined ? [] : leftOutOf(recorded, file)?.functions ?? [], place)])),
    unplaced,
  };
}
