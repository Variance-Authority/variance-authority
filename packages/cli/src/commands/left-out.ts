// compass: variance-authority.reach
/**
 * What an author's `variance-disable` comment leaves out of the recording, as
 * `covering` and `grow` say it: the lines, and each comment that was not
 * followed with why, since such a file is probed whole.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { leftOutIn, leftOutOf, type LeftOutLines, type RecordOfRows } from '@variance-authority/sense/grow-area';
import { readScope } from '@variance-authority/sense/selection';
import { recordedCommit } from '@variance-authority/sense/coverage';
import type { Placement } from '@variance-authority/sense/change';
import type { AskedLines } from './covering-lines.js';
import { runsText } from './covering-at.js';

/** What comments leave out of the asked lines, in the held text's numbers. */
export interface LeftOutAsked extends Omit<LeftOutLines, 'functions'> {
  /** Segments the held text leaves out and the recording did not: the comments were written since. */
  readonly next?: LeftOutLines['lines'];
}

/**
 * What the recording left out of the asked lines, or of the file when no line was asked, as the comments of the text
 * the run went over say it: the held text may have gained or lost them since. `placement` carries those lines into
 * the held text; with no snapshot to place against, the held text is read for both. Undefined when there is nothing.
 */
export function leftOutOfAsked(text: string, file: string, asked: AskedLines | undefined, placement: Placement | undefined): LeftOutAsked | undefined {
  const held = leftOutOf(text, file);
  const recorded = placement === undefined || placement.recorded === text ? held : placement.recorded === undefined ? undefined : leftOutOf(placement.recorded, file);
  const among = (lines: LeftOutLines['lines'], named: readonly number[] | undefined) =>
    named === undefined ? lines : lines.filter(([start, end]) => named.some((line) => start <= line && line <= end));
  const here = asked === undefined ? undefined : [...asked.placed.map((line) => line.held), ...asked.unplaced];
  const left = carriedLines(recorded?.lines ?? [], placement?.place);
  const lines = among(left, here);
  const next = recorded === held ? [] : among(held?.lines ?? [], here)
    .filter(([start, end]) => !left.some((one) => one[0] <= end && start <= one[1]));
  const refused = held?.refused ?? [];
  if (lines.length + refused.length + next.length === 0) return undefined;
  return { lines, refused, ...(next.length === 0 ? {} : { next }) };
}

/** Recorded line ranges where `place` puts them, without those it has no place for; as they are with no `place`. */
export function carriedLines(ranges: LeftOutLines['lines'], place: Placement['place'] | undefined): LeftOutLines['lines'] {
  if (place === undefined) return ranges;
  return ranges.flatMap(([startLine, endLine]): LeftOutLines['lines'] => {
    const now = place({ startLine, endLine })?.lines;
    return now === undefined ? [] : [[now.startLine, now.endLine]];
  });
}

/** The functions comments leave out of each of `files`, by their lines, in the text the record of its rows ran over. */
export function leftOutFunctions(root: string, files: readonly string[], record: RecordOfRows): ReadonlyMap<string, LeftOutLines['functions']> {
  return new Map(leftOutIn(root, new Map(files.map((file) => [file, record]))).map(({ file, functions }) => [file, functions]));
}

/**
 * The functions comments leave out of the files under `scopes`, or of every file, in the text each of `records` ran
 * over, as `readScope` takes them. Git names the files: those that hold the comment in the index or at the commit the
 * record was made at, read out of its own store, and those edited since or not tracked yet. Outside a git checkout
 * none is named.
 */
export async function scopeLeftOut(root: string, scopes: readonly string[], records: readonly string[]): Promise<NonNullable<Parameters<typeof readScope>[0]['leftOut']>> {
  const listed = async (...args: string[]): Promise<readonly string[]> => {
    // `git grep` ends 1 when it finds nothing.
    const { stdout } = await promisify(execFile)('git', [...args, '--', ...scopes], { cwd: root, maxBuffer: Infinity }).catch(() => ({ stdout: '' }));
    return stdout.split('\0').filter(Boolean);
  };
  const holding = (from: string) => listed('grep', '-l', '-z', '-F', '-e', 'variance-disable', from);
  // bound: the files with the comment, and those edited since the commit or not tracked yet
  const [held, edited] = await Promise.all([holding('--cached'), listed('ls-files', '-z', '-m', '-o', '--exclude-standard')]);
  const commits = new Map<string, Promise<readonly string[]>>();
  // Git names a file of a commit after the commit and a colon.
  const heldAt = (cut: string) => commits.get(cut) ?? commits.set(cut, holding(cut).then((files) => files.map((file) => file.slice(cut.length + 1)))).get(cut)!;
  const read = await Promise.all(records.map(async (snapshot, record) => {
    const cut = await recordedCommit(snapshot);
    const files = [...new Set([...held, ...edited, ...(cut === undefined ? [] : await heldAt(cut))])];
    const asked = { snapshot, ...(cut === undefined ? {} : { cut }) };
    return leftOutIn(root, new Map(files.map((file) => [file, asked]))).map(({ file, functions }) => ({ record, file, functions: functions.map(([first, last]): [number, number] => [first, last]) }));
  }));
  return read.flat().filter(({ functions }) => functions.length > 0);
}

/** The sentences: what is left out and what stands for it, what the next run leaves out, then each comment not followed. */
export function leftOutText(file: string, left: LeftOutAsked): readonly string[] {
  const named = (lines: LeftOutLines['lines']): { readonly said: string; readonly one: boolean } => {
    const one = lines.length === 1 && lines[0]![0] === lines[0]![1];
    return { said: `${one ? 'Line' : 'Lines'} ${runsText(lines.map(([startLine, endLine]) => ({ startLine, endLine })))} of ${file}`, one };
  };
  const out = named(left.lines);
  const next = named(left.next ?? []);
  return [
    ...(left.lines.length === 0 ? [] : [
      `${out.said} ${out.one ? 'was' : 'were'} left out of the recording by a comment: it holds nothing from inside, so a case covers ${out.one ? 'it' : 'them'} by entering the code around.`,
    ]),
    ...(left.next === undefined ? [] : [
      `${next.said} ${next.one ? 'is' : 'are'} left out by a comment written since the recording: the next run records nothing inside.`,
    ]),
    ...left.refused.map(({ line, why }) => `The comment at line ${line} of ${file} leaves nothing out, so a run records the whole file: ${why}.`),
  ];
}
