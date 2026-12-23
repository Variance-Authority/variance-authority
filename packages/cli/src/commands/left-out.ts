// compass: variance-authority.reach
/**
 * What an author's `variance-disable` comment leaves out of the recording, as
 * `grow` says it: the lines, and each comment that was not followed with why,
 * since such a file is probed whole.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { leftOutIn, type LeftOutLines, type RecordOfRows } from '@variance-authority/sense/grow-area';
import { readScope } from '@variance-authority/sense/selection';
import { recordedCommit } from '@variance-authority/sense/coverage';
import { runsText } from './covering-at.js';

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

/** The sentences: what is left out and what stands for it, then each comment not followed. */
export function leftOutText(file: string, left: Omit<LeftOutLines, 'functions'>): readonly string[] {
  const named = (lines: LeftOutLines['lines']): { readonly said: string; readonly one: boolean } => {
    const one = lines.length === 1 && lines[0]![0] === lines[0]![1];
    return { said: `${one ? 'Line' : 'Lines'} ${runsText(lines.map(([startLine, endLine]) => ({ startLine, endLine })))} of ${file}`, one };
  };
  const out = named(left.lines);
  return [
    ...(left.lines.length === 0 ? [] : [
      `${out.said} ${out.one ? 'was' : 'were'} left out of the recording by a comment: it holds nothing from inside, so a case covers ${out.one ? 'it' : 'them'} by entering the code around.`,
    ]),
    ...left.refused.map(({ line, why }) => `The comment at line ${line} of ${file} leaves nothing out, so a run records the whole file: ${why}.`),
  ];
}
