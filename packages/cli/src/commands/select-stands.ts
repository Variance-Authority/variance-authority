// compass: variance-authority/runtime/attention
/**
 * Where the tests of a journal last ran, and what a selection says about it.
 *
 * A journal carries tests forward from earlier runs, so its commit is not where
 * each of them ran. Each test is charged what changed since its own stand.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { CommitRuns } from '@variance-authority/sense/commit-runs';
import type { Stand, StandReading } from '@variance-authority/sense/stands';
import { OperatorError } from '../exit.js';
import { listed, many } from './prose-counts.js';
import { gitIn } from './since.js';

/**
 * Where each test in the journal at `at` last ran, as the runs recorded beside
 * it say, with the files changed since each stand named from the top of
 * `repository`, as the journal names them. `undefined` for a journal
 * that names no commit. A runs record that cannot be read is refused, with the reader's sentence
 * naming the file, then `whose` saying whose record it is and where another can be fetched: every test would otherwise be read from a guess, and a guess
 * can skip a test that should run. Under `--diff` the record feeds only a note,
 * so the note says it could not be read and nothing is refused.
 */
export async function standsOf(
  at: string,
  repository: string,
  handed: boolean,
  whose: () => Promise<string>,
): Promise<{ readonly reading: StandReading; readonly stands: readonly Stand[] } | { readonly unread: string } | undefined> {
  const { readCommitRuns } = await import('@variance-authority/sense/commit-runs');
  const { standsAt } = await import('@variance-authority/sense/stands');
  let runs: CommitRuns | undefined;
  try {
    runs = await readCommitRuns(at);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    if (handed) {
      return { unread: `${why}, so whether a test file last ran before the journal's commit is not said; a patch handed in with \`--diff\` is read as the whole change either way` };
    }
    // Whose record it is, and where the mainline's can be fetched, are what the reader can act on; a run often is not.
    throw new OperatorError(
      `${why}. It says where each test in the journal last ran, and a selection that guessed would skip ` +
        `tests that should run.${await whose()}`,
      { cause: error },
    );
  }
  const reading = standsAt(at, runs, gitIn(repository), (test) => existsSync(join(repository, test)));
  return reading === undefined ? undefined : { reading, stands: reading.stands };
}

/**
 * What the journal says about where its tests last ran, as notes after the
 * verdict: one per commit, whose tests that ran over uncommitted texts there
 * are counted apart from the ones that ran over its own, and so are the ones
 * whose run named no texts, which are named: an edit they ran over that is gone
 * from the tree leaves them out, and the reader is who can still run them.
 */
export function standingNotes(reading: StandReading, commit: string): readonly string[] {
  const ran = new Map<string, { readonly at: string; readonly over: boolean; readonly named: boolean; readonly files: string[] }>();
  for (const { commit: at, texts, tests } of reading.stands) {
    const named = texts !== undefined;
    const over = Object.keys(texts ?? {}).length > 0;
    const key = `${at} ${over} ${named}`;
    const one = ran.get(key) ?? { at: at.slice(0, 12), over, named, files: [] };
    for (const test of tests) one.files.push(test);
    ran.set(key, one);
  }
  const notes = [...ran.values()].map(
    ({ at, over, named, files }) =>
      `${many(files.length, 'test file')} last ran at ${at}${over ? ' over uncommitted edits' : ''}, before the journal's commit ` +
      `${commit.slice(0, 12)}, so ${files.length === 1 ? 'it is' : 'they are'} ` +
      `charged what changed from ${over ? `the text ${files.length === 1 ? 'it' : 'they'} ran over` : at} to the tree, read in the journal's lines` +
      (named ? '' : `. The runs record does not say which uncommitted edits ${files.length === 1 ? 'it' : 'they'} ran over, so one taken back since is not seen: ${listed(files)}`),
  );
  const unsaid = reading.assumed === undefined ? reading.unsaid ?? [] : [];
  if (unsaid.length > 0) notes.push(`the runs record does not say which uncommitted edits ${many(unsaid.length, 'test file')} ran over at the journal's commit, so an edit undone since may not be seen: ${listed(unsaid)}`);
  if (reading.widened !== undefined) notes.push(reading.widened);
  if (reading.assumed !== undefined) notes.push(reading.assumed);
  const gone = reading.gone ?? [];
  const [is, it] = gone.length === 1 ? ['is', 'it'] : ['are', 'them'];
  if (gone.length > 0) notes.push(`${many(gone.length, 'test file')} the runs record places before the journal's commit ${commit.slice(0, 12)} ${is} not on disk, so no stand is read for ${it}: ${listed(gone)}`);
  return notes;
}

/**
 * What a patch handed in leaves unread: the tests that last ran before the
 * journal's commit are read against the patch alone, not against what changed
 * before it.
 */
export function handedNotes(reading: StandReading, commit: string): readonly string[] {
  const count = reading.stands.reduce((sum, stand) => sum + stand.tests.length, 0);
  if (count === 0 && reading.widened === undefined) return [];
  const which = count === 0 ? 'some test files' : many(count, 'test file');
  const at = commit.slice(0, 12);
  return [
    `${which} last ran before the journal's commit ${at}, and a patch handed in with \`--diff\` is read as the ` +
      `whole change, so what changed before ${at} is not read for ${count === 1 ? 'it' : 'them'}. Leave out ` +
      '`--diff` to read the working tree against where each test last ran',
  ];
}
