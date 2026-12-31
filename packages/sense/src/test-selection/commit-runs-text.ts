/**
 * The runs record as `coverage.runs.json` holds it (`commit-runs.ts`): the text
 * a run writes, and what any build's text is read as. It is JSON a run wrote,
 * read without its writer's types, so it is read by its fields, never trusted.
 */

// compass: variance-authority.reach

import type { CommitRuns, StandingEntry } from './commit-runs.js';
import { keptTextsOf } from './landed-tree.js';
import { whatLanded, type Landing } from './landings.js';
import { machineOf } from './machine.js';
import { recordDigest } from './record-digest.js';

type Fields = { readonly [field: string]: unknown };

const fieldsOf = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The runs record `text` holds, as this build writes it, or a throw that starts
 * with `named`: JSON a run wrote is read by its fields, so a shape it does not
 * have is refused by name, never met as a `TypeError`. A record a build that
 * keeps no landings wrote reads as one landing, and an install stored beside
 * landings is not read: they say it (`whatLanded`).
 */
export function commitRunsIn(text: string, named: string): CommitRuns {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${named} is not JSON: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
  if (!fieldsOf(parsed)) throw new Error(`${named} is not a JSON object`);
  const { standing, landings: kept, files } = parsed;
  if (standing !== undefined && !Array.isArray(standing)) throw new Error(`${named} holds a \`standing\` that is not a list`);
  const stands: readonly unknown[] = standing ?? [];
  for (const entry of stands) {
    if (!fieldsOf(entry) || !Array.isArray(entry.files)) throw new Error(`${named} holds a \`standing\` entry with no list of test files`);
    if (typeof entry.commit !== 'string') throw new Error(`${named} holds a \`standing\` entry that names no commit`);
  }
  if (kept !== undefined && !Array.isArray(kept)) throw new Error(`${named} holds \`landings\` that is not a list`);
  const finished = (landings: readonly unknown[]): landings is readonly Landing[] =>
    landings.every((landing) => fieldsOf(landing) && Array.isArray(landing.files));
  if (kept !== undefined && !finished(kept)) throw new Error(`${named} holds a landing with no list of the test files it finished`);
  let landings: readonly unknown[];
  // A list beside the landings that is not the one written with them
  // (`commitRunsText`) was rewritten by a build that keeps none, which carried
  // them unread. One it moved to another commit with every file kept is not
  // told apart: it moves a record only to repair one a crash left naming
  // another commit than its snapshot.
  if (kept !== undefined && (!Array.isArray(files) || listsLanded(files, kept))) {
    landings = kept;
  } else if (!Array.isArray(files)) {
    throw new Error(`${named} has no list of the test files that ran at its commit`);
  } else {
    // Written before landings, or rewritten by a build that keeps none: one
    // landing of the files it listed, with its span and install. One of no runs
    // was a seed, stamped when it was seeded, so its time is not held; it names
    // no texts, which came after it.
    const ran = typeof parsed.runs === 'number' && parsed.runs > 0;
    landings = files.length === 0 ? [] : [{
      files,
      ...(ran && parsed.first !== undefined ? { first: parsed.first } : {}),
      ...(ran ? { latest: parsed.latest, runs: parsed.runs } : {}),
      ...(parsed.installed === undefined ? {} : { installed: parsed.installed }),
    }];
  }
  // An install, texts or a machine that are not one are left out, where they
  // stand and on a landing: an install not known compares from the record's
  // commit, which skips nothing more, and texts not known say so.
  const storySnapshot = typeof parsed.storySnapshot === 'string' ? parsed.storySnapshot : undefined;
  const snapshot = typeof parsed.snapshot === 'string' ? parsed.snapshot : undefined;
  const known = (of: Fields): Fields => {
    const { installed, texts: earlier, dirtyTexts, machine, storyRun, ...rest } = of;
    const install = keptTextsOf(installed);
    const ranOver = keptTextsOf(dirtyTexts);
    const measured = ranOver === undefined ? keptTextsOf(earlier) : undefined;
    const ranOn = machineOf(machine);
    return {
      ...rest,
      ...(install === undefined ? {} : { installed: install }),
      ...(ranOver === undefined ? {} : { texts: ranOver }),
      // A version before `dirtyTexts` named the measured files alone, so what else was edited is not known.
      ...(measured === undefined ? {} : { texts: measured, measuredOnly: true }),
      ...(ranOn === undefined ? {} : { machine: ranOn }),
      ...(storySnapshot !== undefined && typeof storyRun === 'string' && storyRun !== '' ? { storyRun } : {}),
    };
  };
  return {
    ...(parsed.commit === undefined ? {} : { commit: parsed.commit }),
    ...(parsed.over === undefined ? {} : { over: parsed.over }),
    latest: parsed.latest,
    runs: parsed.runs,
    ...(standing === undefined ? {} : { standing: (stands as Fields[]).map(known) }),
    landings: (landings as Fields[]).map(known),
    ...(storySnapshot === undefined ? {} : { storySnapshot }),
    ...(snapshot === undefined ? {} : { snapshot }),
    ...(parsed.part === true ? { part: true } : {}),
  } as unknown as CommitRuns;
}

/** Whether `files` lists what `landings` finished, as `commitRunsText` wrote it beside them. */
function listsLanded(files: readonly unknown[], landings: readonly Landing[]): boolean {
  const landed = new Set<unknown>(whatLanded(landings).files);
  const listed = new Set(files);
  return listed.size === landed.size && [...listed].every((file) => landed.has(file));
}

/**
 * The text of `record` as a run writes it. Beside its landings it lists the
 * files they finished (`whatLanded`) as `files`, which a build that keeps no
 * landings reads as the files that ran at the record's commit and fails
 * without. A file its landings ran only in part is not among them, so such a
 * build places it where `standing` does. `commitRunsIn` reads the list only to
 * know whether the landings are still the ones written with it. The texts a
 * landing or a stand ran over are written as `dirtyTexts`, and an earlier
 * version's stay under its own name, so a carry never makes them say more.
 */
export function commitRunsText(record: CommitRuns): string {
  const written = <At extends Pick<StandingEntry, 'texts' | 'measuredOnly'>>({ texts, measuredOnly, ...at }: At) => ({
    ...at,
    ...(texts === undefined ? {} : measuredOnly === true ? { texts } : { dirtyTexts: texts }),
  });
  const { landings, standing, ...rest } = record;
  return `${JSON.stringify({
    ...rest,
    ...(standing === undefined ? {} : { standing: standing.map(written) }),
    landings: landings.map(written),
    files: whatLanded(landings).files,
  }, null, 2)}\n`;
}

/** The runs record after its snapshot and the cases it placed can no longer be paired. */
export function withoutStoryRuns({ storySnapshot: _, landings, standing, ...record }: CommitRuns): CommitRuns {
  const without = <At extends Pick<StandingEntry, 'storyRun'>>({ storyRun: _storyRun, ...at }: At): Omit<At, 'storyRun'> => at;
  return { ...record, landings: landings.map(without), ...(standing === undefined ? {} : { standing: standing.map(without) }) };
}

/** A run may carry story provenance forward only from the snapshot it actually layered over. */
export function storyRunsOver(record: CommitRuns | undefined, over: Uint8Array | string | undefined): CommitRuns | undefined {
  if (record?.storySnapshot === undefined) return record;
  const digest = typeof over === 'string' || over === undefined ? over : recordDigest(over);
  return record.storySnapshot === digest ? record : withoutStoryRuns(record);
}

/**
 * `held` as the seed of a checkout that has not run: none of its runs are this
 * checkout's, and a record laid on a seed holds no part of the suite of its own.
 */
export function seedRunsText({ part: _part, ...held }: CommitRuns): string {
  return commitRunsText({ ...held, runs: 0 });
}
