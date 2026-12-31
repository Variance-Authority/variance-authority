/**
 * What the reader made of each changed file, as the lines a run prints.
 *
 * Two selectors print this: `variance run --since` and `variance select` in the
 * CLI, which answers in Rust or in Node. The addon owns
 * the wording (`reading_lines.rs`), so every one of them prints the same line; a
 * second copy of a printed finding drifts from the first the day one of them
 * learns a new verdict.
 *
 * A reading is a fact about the change, not about the tests, so it is printed
 * whichever way the selection went. A test in `unseen` gets a line of its own:
 * it loaded the file by an import the file graph does not list, so it is named
 * rather than selected, and the fix is the missing edge.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { native, nativeRefusal } from '../addon.js';
import type { ProbeCutGap } from '../native-reading-lines.js';
import { isUnasked, type ExecutionNarrowing, type Unasked } from './narrowing.js';
import type { FileReading } from './reading.js';

/** The lists a narrowing names its unread files in, and its readings. */
type Listed = Pick<ExecutionNarrowing, 'unread' | 'declined' | 'stale' | 'ignored' | 'readings'>;

/**
 * The narrowing with a reading for every changed file: the readers' own, then
 * one per file no reader was asked of, by the first list that names it, and
 * `answered` for a file no list names. The selection projects every list with
 * the `changed` files; `stale` holds recorded names, so a built twin is read
 * back onto the changed file `knownAs` gives it. A caller that edits `unread`
 * after it calls this again with neither, and the other lists' readings stand:
 * a line never contradicts the count beside it.
 */
export function withEveryReading<N extends Listed>(
  narrowing: N,
  changed?: Iterable<string>,
  knownAs: (file: string) => readonly string[] = (file) => [file],
): N {
  const readings = narrowing.readings ?? [];
  const read = readings.filter((one) => one.verdict !== undefined || !isUnasked(one.unread));
  const unasked = readings.filter(
    (one): one is { readonly file: string; readonly unread: Unasked } => !read.includes(one),
  );
  const said = new Set(read.map((one) => one.file));
  const more: FileReading[] = [];
  const say = (unread: Unasked) => (file: string) => {
    if (said.has(file)) return;
    said.add(file);
    more.push({ file, unread });
  };
  narrowing.unread.forEach(say('nothing'));
  const files = [...(changed ?? [])];
  if (changed === undefined) {
    for (const one of unasked) if (one.unread !== 'nothing' && one.unread !== 'answered') say(one.unread)(one.file);
  } else {
    const owner = new Map<string, string>();
    for (const file of files) for (const name of knownAs(file)) if (!owner.has(name)) owner.set(name, file);
    (narrowing.declined ?? []).forEach(say('declined'));
    [...new Set(narrowing.stale.map((name) => owner.get(name) ?? name))].sort(codeUnitOrder).forEach(say('stale'));
    (narrowing.ignored ?? []).forEach(say('ignored'));
  }
  [...files, ...unasked.map((one) => one.file)].sort(codeUnitOrder).forEach(say('answered'));
  return { ...narrowing, readings: [...read, ...more] };
}

/**
 * One line per reading saying how its file was read, or why it was not, and
 * one line per test that loaded it through an import the graph does not list.
 * A selection gives every changed file a reading, so every one is named here;
 * the summary notes count each kind and say its remedy. Empty for no readings.
 *
 * What a verdict charges is said once, on the first line that prints that
 * verdict, and the lines after it print the verdict alone: a change to forty
 * files that all read `bodies` is one explanation and forty names, not forty
 * copies of the explanation.
 *
 * `byLines` is the selection's own word that a `values` or a `load` charged the
 * changed lines alone, as a journey file's selection does.
 */
export function readingLines(readings: readonly FileReading[], byLines = false): readonly string[] {
  if (readings.length === 0) return [];
  const addon = native();
  if (addon?.readingLines === undefined) {
    throw new Error(`how a changed file was read is said by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  }
  return addon.readingLines(readings, byLines);
}

/** The recipe a coverage record names and whether this build follows it. */
export function recordedProbeRecipe(file: string): { readonly name: string; readonly current: boolean } | undefined {
  return native()?.recordedProbeRecipe?.(file) ?? undefined;
}

/** Describe the different probes that cut a record and locate a current shared record when available. */
export function formatProbeNote(
  record: string,
  recordedUnder: string,
  current?: { readonly commit: string; readonly coverage: string },
  cut?: ProbeCutGap,
  readerFlag?: string,
): string {
  const addon = native();
  if (addon?.formatProbeNote === undefined) {
    throw new Error(`a record's probe gap is said by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  }
  return addon.formatProbeNote(record, recordedUnder, current, cut, readerFlag);
}
