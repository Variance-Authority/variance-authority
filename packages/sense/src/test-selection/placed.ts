import { askCoverageFile } from './coverage-file.js';
import { changedLines, diffPath, gapAfter, type LineRange } from './diff-lines.js';
import { editLines, type EditLines } from './edit-lines.js';
import { frameOf } from './frame.js';
import { keptTexts } from './kept-texts.js';
import { findModules } from './lookup.js';
import { textAtRecording } from './recorded-text.js';
import { diffTexts } from './text-diff.js';

/** Lines of the text an editor holds, inclusive. */
export interface HeldLines {
  readonly startLine: number;
  readonly endLine: number;
}

/**
 * Where a file's recorded line numbers stand in the text somebody holds now.
 *
 * - `recorded`: the text is the one the suite ran over, so every line number
 *   is already a place in it.
 * - `mapped`: the text differs, and the text the suite ran over was found at
 *   the recorded commit. {@link Placement.place} carries each range through the
 *   lines the edit left alone.
 * - `stale`: the text differs and the recorded text cannot be found, so no
 *   recorded line number is a place in anything held.
 */
export interface Placement {
  readonly frame: 'recorded' | 'mapped' | 'stale';
  /** The commit the record stands at, when it says. */
  readonly at?: string;
  /** The text the record's lines are numbered in: the held one under `recorded`, the one found under `mapped`. */
  readonly recorded?: string;
  /**
   * A recorded range in the held text. `moved` when an edit touched it, with
   * the lines it spans now; absent when the edit removed every line of it.
   */
  place(range: HeldLines): { readonly lines: HeldLines; readonly moved: boolean } | undefined;
  /** The recorded line a held line was, or absent when an edit wrote it. */
  recordedLine(line: number): number | undefined;
  /** The lines an edit wrote in the held text, when both texts were available. */
  unplacedLines?(): readonly number[];
}

/**
 * Frame each held text against the snapshot that recorded its file, by the
 * digest the recorder wrote beside its rows (`frameOf`), and map its lines from
 * the recorded text, the one at the recorded commit or the one its landing
 * kept, by git's `diff --no-index`. A file with no instrumented row is absent.
 */
export function placeInTexts(snapshot: string, root: string, texts: ReadonlyMap<string, string>): ReadonlyMap<string, Placement> {
  // The snapshot is opened once, and the recorded texts are read together.
  const asked = askCoverageFile(snapshot, (coverage) => {
    const sourceAt = textAtRecording(root, texts.keys());
    const kept = keptTexts(root);
    const frames = new Map<string, { readonly frame: 'recorded' } | { readonly frame: 'stale' } | { readonly frame: 'mapped'; readonly text: string }>();
    for (const [file, text] of texts) {
      const rows = findModules(coverage, file).filter((module) => coverage.moduleInstrumented.at(module) === 1);
      // No digest to hold the text against, which is not a frame, and not `stale`.
      if (rows.length === 0) continue;
      const rowsOf = new Map([[file, rows]]);
      if (frameOf(coverage, [file], rowsOf, () => text) !== 'stale') {
        frames.set(file, { frame: 'recorded' });
        continue;
      }
      const recorded = frameOf(coverage, [file], rowsOf, sourceAt, kept);
      frames.set(file, typeof recorded === 'string' ? { frame: 'stale' } : { frame: 'mapped', text: recorded.text });
    }
    return { commit: coverage.commit, frames };
  });
  const at = asked.commit === undefined ? {} : { at: asked.commit };
  const placements = new Map<string, Placement>();
  for (const [file, framed] of asked.frames) {
    const text = texts.get(file)!;
    if (framed.frame === 'stale') {
      placements.set(file, { frame: 'stale', ...at, place: () => undefined, recordedLine: () => undefined });
    } else if (framed.frame === 'recorded') {
      placements.set(file, { frame: 'recorded', ...at, recorded: text, place: (lines) => ({ lines, moved: false }), recordedLine: (line) => line });
    } else {
      const hunks = hunksBetween(framed.text, text);
      placements.set(file, {
        frame: 'mapped', ...at, recorded: framed.text, place: editLines(hunks).place, recordedLine: editLines(hunks).back,
        unplacedLines: () => unplacedLines(hunks),
      });
    }
  }
  return placements;
}

/** {@link placeInTexts} for one file. */
export function placeInText(snapshot: string, root: string, file: string, text: string): Placement | undefined {
  return placeInTexts(snapshot, root, new Map([[file, text]])).get(file);
}

/**
 * A range of the text `from` placed in the text `to`, through git's line map
 * between the two: whole and unmoved when no hunk touched it, `moved` when one
 * did, absent when the edit removed every line of it. `covering` reads it with
 * the held text as `from` and the text a test file ran over as `to`, so a line
 * or a function an edit elsewhere in the file left alone is the same in both.
 */
export function placeAcross(from: string, to: string): Placement['place'] {
  return editLines(hunksBetween(from, to)).place;
}

/** One `-U0` hunk: old lines `oldStart..+oldCount` became new `newStart..+newCount`. */
export interface Hunk {
  readonly oldStart: number;
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
}

function hunksBetween(recorded: string, held: string): readonly Hunk[] {
  return hunksOf(diffTexts(recorded, held));
}

/** The hunk headers of a `-U0` diff, in order. */
export function hunksOf(diff: string): readonly Hunk[] {
  const hunks: Hunk[] = [];
  for (const match of diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
    hunks.push({
      oldStart: Number(match[1]),
      oldCount: match[2] === undefined ? 1 : Number(match[2]),
      newStart: Number(match[3]),
      newCount: match[4] === undefined ? 1 : Number(match[4]),
    });
  }
  return hunks;
}

/**
 * The hunks of a `-U0` diff over many files, by the name each file had on the
 * old side, or the new one for a file the old side did not have. A file whose
 * lines the diff does not show — unchanged, or only its mode — is not held, and
 * a reader takes its lines where they were.
 */
export function hunksByFile(diff: string): ReadonlyMap<string, readonly Hunk[]> {
  return new Map(fileParts(diff).map(([file, part]) => [file, hunksOf(part)]));
}

/** A diff cut by file, under the name {@link hunksByFile} gives each. */
function fileParts(diff: string): readonly (readonly [string, string])[] {
  const parts: (readonly [string, string])[] = [];
  for (const part of diff.split(/^(?=diff --git )/mu)) {
    const old = /^--- (.*)$/mu.exec(part);
    const added = /^\+\+\+ (.*)$/mu.exec(part);
    const file = (old === null ? undefined : diffPath(old[1]!)) ?? (added === null ? undefined : diffPath(added[1]!));
    if (file !== undefined) parts.push([file, part]);
  }
  return parts;
}

/** A `-U0` diff read for its lines and for the hunks that say where they stand on the new side. */
export interface ChangeRead {
  readonly lines: ReadonlyMap<string, readonly LineRange[]>;
  readonly hunks: ReadonlyMap<string, readonly Hunk[]>;
}

/** A `-U0` diff read as a {@link ChangeRead}: its changed lines and its hunks, per file. */
export function changeReadOf(diff: string): ChangeRead {
  return { lines: changedLines(diff), hunks: hunksByFile(diff) };
}

/**
 * The part of a change that wrote lines. A hunk that only removed lines wrote
 * none, so it goes, and the lines it charged go with it; a file left with no
 * hunk goes whole. Read whole, the gap such a hunk opens is charged to its
 * neighbours, which would credit them with lines nobody wrote there. `-U0` hunks' old sides are disjoint, so a line lies in at
 * most one hunk, and `lines` and `hunks` stay one reading of the same hunks.
 */
export function writtenOf(change: ChangeRead): ChangeRead {
  const lines = new Map<string, readonly LineRange[]>();
  const hunks = new Map<string, readonly Hunk[]>();
  for (const [file, all] of change.hunks) {
    const wrote = all.filter((hunk) => hunk.newCount > 0);
    if (wrote.length === 0) continue;
    const { place } = editLines(all);
    hunks.set(file, wrote);
    lines.set(file, (change.lines.get(file) ?? []).filter(({ start, end }) => place({ startLine: start, endLine: end }) !== undefined));
  }
  return { lines, hunks };
}

/** A hunk, with the lines `changedLines` charged to it alone. */
interface ChargedHunk {
  readonly hunk: Hunk;
  readonly lines: readonly LineRange[];
}

/** One file's part of a diff, hunk by hunk: `changedLines` reads each under the file's header. */
function chargedHunks(part: string): readonly ChargedHunk[] {
  const [header = '', ...bodies] = part.split(/^(?=@@ )/mu);
  return bodies.map((body) => ({ hunk: hunksOf(body)[0]!, lines: [...changedLines(header + body).values()].flat() }));
}

/**
 * A change listed from one commit, read in the numbers of another: `diff` runs
 * from that other commit to the same tree. Every file listed stays. A line
 * cannot be placed by {@link editLines} here: a line the record's side wrote
 * has no place to go, and a hunk both sides wrote is read at its own grain.
 */
export function changeInRecord(diff: string, listed: ChangeRead): ReadonlyMap<string, readonly LineRange[]> {
  const read = listedParts(diff, listed);
  const lines = changedLines(read);
  const hunks = new Map(fileParts(read).map(([file, part]) => [file, chargedHunks(part)]));
  return new Map([...listed.lines].map(([file, whole]) => [file, inRecord(lines.get(file), hunks.get(file) ?? [], listed.hunks.get(file), whole)]));
}

/**
 * The parts of `diff` that name a listed file, on either side, so what is parsed
 * follows the change rather than how far the record stands from the tree. Each
 * part's names are `changedLines`' own, read from its header alone: a part with
 * no hunk, a binary, names its file there too.
 */
function listedParts(diff: string, listed: ChangeRead): string {
  const named = (part: string): boolean => {
    const body = part.search(/^@@ /mu);
    return [...changedLines(body === -1 ? part : part.slice(0, body)).keys()].some((file) => listed.lines.has(file));
  };
  return diff.split(/^(?=diff --git )/mu).filter(named).join('');
}

/**
 * One listed file in the record's numbers. The record's own hunks that meet the
 * change stay whole, as hunks are the grain where both sides wrote, and every
 * other line of the change is carried back to the line the record holds it on.
 * A file the change names with no hunk, a binary or a mode alone, is charged
 * whole, whatever lines the record's side wrote in it.
 */
function inRecord(ranges: readonly LineRange[] | undefined, hunks: readonly ChargedHunk[], change: readonly Hunk[] | undefined, whole: readonly LineRange[]): readonly LineRange[] {
  if (change === undefined || change.length === 0) return whole;
  if (ranges !== undefined && hunks.length === 0) return ranges;
  const { meets } = editLines(change);
  const written = hunks.filter(({ hunk }) => meets(hunk)).flatMap(({ lines }) => lines);
  const held = editLines(hunks.map(({ hunk }) => hunk));
  return [...written, ...change.flatMap((hunk) => carried(hunk, held))].sort((one, other) => one.start - other.start || one.end - other.end);
}

/** The lines the record holds that a hunk of the change stands on: a line a hunk from the record wrote has none, and a removal no such hunk met opens a gap there. */
function carried(change: Hunk, held: EditLines): readonly LineRange[] {
  if (change.newCount === 0) {
    if (held.meets(change)) return [];
    const line = held.back(change.newStart);
    return line === undefined ? [] : [gapAfter(line)];
  }
  const runs: { start: number; end: number }[] = [];
  for (let at = change.newStart; at < change.newStart + change.newCount; at++) {
    const line = held.back(at);
    if (line === undefined) continue;
    const run = runs.at(-1);
    if (run?.end === line - 1) run.end = line;
    else runs.push({ start: line, end: line });
  }
  return runs;
}

function unplacedLines(hunks: readonly Hunk[]): readonly number[] {
  const lines: number[] = [];
  for (const hunk of hunks) {
    for (let line = hunk.newStart; line < hunk.newStart + hunk.newCount; line += 1) lines.push(line);
  }
  return lines;
}
