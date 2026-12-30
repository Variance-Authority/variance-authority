// compass: variance-authority.reach
/**
 * The changed files no recorded test entered, for a run that keeps no test
 * because of it. `variance select` prints a reading for each changed file, and
 * a runner prints only the selection's notes, where such an edit and a comment
 * read alike. `reading.notes` is left as it is, so `variance select` prints the
 * reading alone.
 */

import { listed } from './prose-counts.js';
import type { SuiteReading } from './select-suite.js';

/** The selection, with a first note that names the files the selector found no test entered, where there are any. */
export function withUntested(selection: SuiteReading): SuiteReading {
  const { commit, unentered: files = [] } = selection.reading;
  if (files.length === 0 || commit === undefined) return selection;
  const note = `this suite's record holds no test that entered the change to ${listed(files)}: ` +
    `\`variance covering --since ${commit.slice(0, 12)}\` lists the lines no test covers`;
  return { ...selection, notes: [note, ...selection.notes] };
}
