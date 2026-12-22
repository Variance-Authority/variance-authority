/**
 * The recorded line numbers, placed in the text the question holds.
 *
 * Every range the index answers with is numbered in the text the suite ran
 * over. An editor holds another text the moment somebody types, and a range
 * painted at its recorded numbers then lands on whatever code occupies them
 * now — a different function, belonging to different tests, or to none. So the
 * answer about a file says which frame it is in, and carries each range to
 * where its lines stand in the held text.
 *
 * The held text is the file on disk unless `--text` names another: `-` reads
 * it from standard input, which is how an editor asks about a buffer it has not
 * saved. The frame is checked only against a snapshot, because the digest it is
 * checked against lives there: the one the index was read from beside, or a
 * record handed in by path that names the commit it was made at. A journey file
 * handed in by path names no snapshot of its own.
 */

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { declaredSuites } from '@variance-authority/sense/suites';
import {
  coveringTestsInFile,
  innermostAt,
  outermostOf,
  reachOf,
  regionRecord,
  stateOf,
  type CoveringOptions,
  type ExecutionBlock,
  type ExecutionIndex,
  type RangeState,
  type Reach,
  type SourceTestRange,
} from '@variance-authority/sense/execution';
import { placeRegions, type HeldLines, type Placement } from '@variance-authority/sense/change';
import { placeCases } from '@variance-authority/sense/cases';
import { readableTestCoverage } from '@variance-authority/sense/mainline';
import { recordedCommit } from '@variance-authority/sense/coverage';
import type { Covering } from './covering.js';
import type { CoveringRegion } from '@variance-authority/sense/covering';
import type { LeftOutLines } from '@variance-authority/sense/grow-area';
import { OperatorError } from '../exit.js';
import { carriedLines } from './left-out.js';
import type { CoveringAt, CoveringQuestion, CoveringSource } from '../covering-args.js';

/** A recorded range where it stands in the held text, and the one state it is painted as. */
export interface CoveringRange extends SourceTestRange {
  /** Absent when the record cannot tell; see `stateOf`. */
  readonly state?: RangeState;
  /** An edit since the recording touched the range; its lines are the ones it spans now. */
  readonly moved?: true;
}

/**
 * Frame the file a question names in `text`, the one {@link heldText} read,
 * against `snapshot`, the record {@link recordOf} found; `unheld` when no text
 * is held to frame, the file being off disk and no `--text` given; or nothing
 * when there is no snapshot to frame it against. `index` is the record's case
 * index before `--where` narrowed it, whose lines are the ones placed.
 */
export async function placementFor(
  request: CoveringAt,
  snapshot: string | undefined,
  text: string | undefined,
  index: ExecutionIndex | undefined,
): Promise<Placement | { readonly unheld: true } | undefined> {
  if (text === undefined) return { unheld: true };
  if (snapshot === undefined || !existsSync(snapshot)) return undefined;
  return placeCases(snapshot, request.root, new Map([[request.file, text]]), index?.modules ?? []).get(request.file);
}

/** A source with the record already resolved for it, when one was. */
type CoveringRead = CoveringSource & Pick<CoveringQuestion, 'record'>;

/**
 * The snapshot holding the case index at `from`, and the commit it was made
 * at when it says. A record handed in by path can supply its own snapshot
 * when it names the commit it was made at.
 */
export async function recordOf(
  request: CoveringRead,
  from: string,
): Promise<{ readonly snapshot: string; readonly at: string | undefined } | undefined> {
  const snapshot = await snapshotFor(request);
  if (snapshot !== undefined && from === snapshot) return { snapshot, at: await recordedCommit(snapshot) };
  const at = await recordedCommit(from);
  return at === undefined ? undefined : { snapshot: from, at };
}

/**
 * The snapshot beside the record the question reads, which every question but
 * `--execution` has already found. That one names its record, so nothing is
 * asked of the share.
 *
 * Undefined for an index handed in by path in a repository that declares
 * suites and a question that names none: no declared record is that index's,
 * so there is no snapshot to frame it against or date it by.
 *
 * It is the snapshot in the nearest cache layer holding one, the layer the
 * index beside it is read from.
 */
export async function snapshotFor(request: CoveringRead): Promise<string | undefined> {
  if (request.record !== undefined) return request.record;
  try {
    if (request.execution !== undefined && declaredSuites(request.root) !== undefined) return undefined;
    return await readableTestCoverage(request.root, { suite: request.suite });
  } catch {
    return undefined;
  }
}

export async function heldText(request: CoveringAt): Promise<string | undefined> {
  if (request.held !== undefined) return request.held;
  if (request.text === '-') return readStandardInput();
  if (request.text !== undefined) {
    try {
      return await readFile(resolve(request.text), 'utf8');
    } catch (error) {
      throw new OperatorError(
        `\`--text ${request.text}\` could not be read (${error instanceof Error ? error.message : String(error)}).`,
      );
    }
  }
  // A file the run loaded and the tree no longer holds has no text to place a
  // range in, and that is not a frame: the answer stays in recorded numbers.
  return readFile(resolve(request.root, request.file), 'utf8').catch(() => undefined);
}

async function readStandardInput(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * The ranges of `file` where they stand now, each with its state. The regions
 * are placed first and the ranges read from them, since a range can span two
 * functions and only a region has a place of its own ({@link placeRegions}).
 * What an edit removed whole has nowhere in the held text to paint it.
 */
export function placedRanges(
  index: ExecutionIndex,
  file: string,
  options: CoveringOptions,
  placement: Placement | undefined,
  leftOut: LeftOutLines['functions'] = [],
): readonly CoveringRange[] {
  const module = index.modules.find((one) => one.file === file);
  if (module === undefined || placement === undefined || placement.frame === 'recorded') return statedRanges(coveringTestsInFile(index, file, options), leftOut);
  const placed = placeRegions(module, placement);
  const recordedAs = new Map<string, ExecutionBlock[]>();
  const blocks = module.blocks.flatMap((block) => {
    const lines = placed.get(block)?.lines;
    if (lines === undefined) return [];
    const now = { ...block, startLine: lines.startLine, endLine: lines.endLine };
    recordedAs.set(regionKey(now), [...(recordedAs.get(regionKey(now)) ?? []), block]);
    return [now];
  });
  const { loadedIn } = options;
  const ranges = coveringTestsInFile(
    { ...index, modules: index.modules.map((one) => (one === module ? { ...module, blocks } : one)) },
    file,
    { ...options, ...(loadedIn === undefined ? {} : { loadedIn: (block) => (recordedAs.get(regionKey(block)) ?? []).flatMap(loadedIn) }) },
  );
  /** The recorded regions a line of the held text lies in, innermost only. */
  const heldIn = (line: number) => innermostAt(blocks, line).flatMap((block) => recordedAs.get(regionKey(block)) ?? []);
  const touched = ({ startLine, endLine }: HeldLines): boolean => {
    let last = placement.recordedLine(startLine - 1);
    for (let line = startLine; line <= endLine + 1; line += 1) {
      const recorded = placement.recordedLine(line);
      if (recorded === undefined && line <= endLine) return true;
      // Lines an edit removed at the range's edge are its own where they lay in the region it lies in.
      if (last !== undefined && recorded !== undefined && recorded > last + 1) {
        if (line > startLine && line <= endLine) return true;
        const own = heldIn(line === startLine ? startLine : endLine);
        for (let gone = last + 1; gone < recorded; gone += 1) {
          if (innermostAt(module.blocks, gone).some((block) => own.includes(block))) return true;
        }
      }
      last = recorded;
    }
    return false;
  };
  return statedRanges(ranges, carriedLines(leftOut, placement.place)).map((range) => (touched(range) ? { ...range, moved: true } : range));
}

/** What tells one region of a file from another, wherever its lines are numbered. */
export const regionKey = ({ kind, name, startLine, endLine }: Pick<ExecutionBlock, 'kind' | 'name' | 'startLine' | 'endLine'>): string =>
  `${kind}\0${name}\0${startLine}\0${endLine}`;

/** Each range with its state, where a comment leaves none of its code out of the recording. */
export function statedRanges(ranges: readonly SourceTestRange[], leftOut: LeftOutLines['functions'] = []): readonly CoveringRange[] {
  return ranges.map((range) => {
    const unseen = leftOut.some(([first, last]) => first <= range.endLine && range.startLine <= last);
    const state = stateOf(unseen ? { ...range, leftOut: true } : range);
    return state === undefined ? range : { ...range, state };
  });
}

/** The state a changed region adds up to, read from `regionRecord`. */
export function regionState(region: CoveringRegion): RangeState | undefined {
  return stateOf(regionRecord(region));
}

/**
 * What a region no case called adds up to, or undefined where a case called
 * it: a case that was inside it only while its module loaded did not call it.
 * It is `reachOf`, the reading the whole-file answer's unentered regions take
 * too, so the handover and every `covering` answer cannot disagree on a part.
 */
export function unrunOf(region: CoveringRegion): Exclude<Reach, 'entered'> | undefined {
  const reach = reachOf(regionRecord(region));
  return reach === 'entered' ? undefined : reach;
}

/** The regions a reader counts among `regions` (`outermostOf`), each with its reach: `unrunOf`'s, or `entered` where a case called it. */
export function outermostReachOf<Region extends CoveringRegion>(regions: readonly Region[]): readonly { readonly region: Region; readonly reach: Reach }[] {
  return outermostOf(regions.map((region) => ({ region, kind: region.kind, startLine: region.startLine, endLine: region.endLine, reach: unrunOf(region) ?? ('entered' as const) })));
}

/** How the lines of an answer stand in the held text, as the answer says it. */
export function framedBy({ frame, cutApart }: Placement): Pick<Covering, 'frame' | 'cutApart'> {
  return { frame, ...(cutApart === undefined ? {} : { cutApart }) };
}
