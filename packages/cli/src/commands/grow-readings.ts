// compass: variance-authority.reach
/**
 * The readings `variance grow` hands `growArea`: one per suite whose record
 * `covering`'s reader read, carrying the lines `--since` changed in that
 * record's numbers, each later cut's diff to the file's frame, and every
 * region's and case's package. Git and the manifests are read here; what the
 * readings license is `growArea`'s.
 */

import {
  framesOf,
  hunksByFile,
  regionCaseFiles,
  type GrowPackage,
  type GrowReading,
  type Hunk,
} from '@variance-authority/sense/test-selection';
import { OperatorError } from '../exit.js';
import { packageName, packageOf } from '../package-home.js';
import { changeSince, type ListedChange } from './covering-since.js';
import type { SuiteAnswer } from './covering-suites.js';
import { unreadDiff } from './base-diff.js';
import { diffSince } from './since.js';

/** A read suite's record: the commit it names, and its files as the record says them. */
export interface GrowRecord {
  readonly from: string;
  readonly changed?: readonly { readonly file: string; readonly absentAt?: string }[];
}

export interface GrowReadings {
  readonly readings: readonly GrowReading[];
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  /** Each read suite's record, in `read`'s order. */
  readonly records: readonly GrowRecord[];
  /** Suites whose records could not be read, and why. */
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

/** One reading per suite covering read, with `--since`'s changed lines and every cut joined to its file's frame. */
export async function growReadings(
  suites: readonly SuiteAnswer[],
  since: { readonly listed: ListedChange; readonly at: string } | undefined,
  root: string,
): Promise<GrowReadings> {
  const readings: GrowReading[] = [];
  const read: string[] = [];
  const records: GrowRecord[] = [];
  const refused: { suite: string; reason: string }[] = [];
  const cuts: (string | undefined)[] = [];
  for (const one of suites) {
    if ('reason' in one) {
      refused.push({ suite: one.suite, reason: one.reason });
      continue;
    }
    read.push(one.suite);
    records.push({ from: one.from, ...(one.changed === undefined ? {} : { changed: one.changed }) });
    const touched = since === undefined ? undefined : await changeSince(since.listed, since.at, root, one.at);
    cuts.push(one.at);
    readings.push({ changes: one.changed ?? [], ...(touched === undefined ? {} : { touched }), ...(one.at === undefined ? {} : { cut: one.at }), suite: one.suite });
  }
  await joinCuts(readings, cuts, root);
  return { readings, read, records, refused };
}

/**
 * A file's rows are said in the first reading that recorded it (`framesOf`): every
 * later reading of the file cut at another known commit is given its diff to that
 * reading's text, read once per pair of commits.
 */
async function joinCuts(readings: GrowReading[], cuts: readonly (string | undefined)[], root: string): Promise<void> {
  const frames = framesOf(readings);
  const diffs = new Map<string, Promise<ReadonlyMap<string, readonly Hunk[]>>>();
  for (const [at, reading] of readings.entries()) {
    const toFrame = new Map<string, readonly Hunk[]>();
    for (const { file } of reading.changes) {
      const from = cuts[at];
      const to = cuts[frames.get(file) ?? at];
      if (from === undefined || to === undefined || from === to) continue;
      const diff = diffs.get(`${from}\0${to}`) ?? diffs.set(`${from}\0${to}`, diffBetween(from, to, root)).get(`${from}\0${to}`)!;
      toFrame.set(file, (await diff).get(file) ?? []);
    }
    if (toFrame.size > 0) readings[at] = { ...reading, toFrame };
  }
}

/** Each file's diff from the text at `from` to the text at `to`. */
async function diffBetween(from: string, to: string, root: string): Promise<ReadonlyMap<string, readonly Hunk[]>> {
  const diff = await diffSince(from, [], from, { cwd: root, unified: 0, to });
  if (diff === undefined) throw new OperatorError(unreadDiff('The record', from), { kind: 'undiffed' });
  return hunksByFile(diff);
}

/**
 * Every region's file and the file of every case its record names (`regionCaseFiles`), each with its package: own is the
 * same manifest directory (`packageOf`), the rule `covering --in-package`
 * narrows by; the name is only what a reader is shown.
 */
export function packagesOf(root: string, readings: readonly GrowReading[]): ReadonlyMap<string, GrowPackage> {
  const named = new Map<string, string>();
  const packages = new Map<string, GrowPackage>();
  const add = (file: string): void => {
    if (packages.has(file)) return;
    const home = packageOf(root, file) ?? '';
    const name = named.get(home) ?? named.set(home, home === '' ? '.' : packageName(root, home)).get(home)!;
    packages.set(file, { home, name });
  };
  for (const reading of readings) {
    for (const change of reading.changes) {
      add(change.file);
      for (const region of change.regions) for (const file of regionCaseFiles(region)) add(file);
    }
  }
  return packages;
}
