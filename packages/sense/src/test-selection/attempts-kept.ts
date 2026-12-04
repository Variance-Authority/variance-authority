/**
 * The attempts section (`attempts-record.ts`) as everything after recording
 * reads and lays it: in the addon, `native/src/record_attempts_napi.rs`, so no
 * list of a record's cases is built here. A section that does not read
 * against its case index — none beside it, another length, a layout before
 * this one, damage — is not kept, the one verdict every reader takes; none of
 * them meets it as an error.
 */

// compass: variance-authority.reach

import { native } from '../addon.js';
import { whyAbsent } from './native-modules.js';
import type { RecordedAttempt } from './attempts-record.js';
import type { NativeAttemptsRun, NativeCaseAttempt, NativeScanner } from '../native.js';

type Attempt = Omit<RecordedAttempt, 'case'>;

function attemptsAddon<K extends 'attemptsKept' | 'retriedAttempts' | 'attemptsOf' | 'layAttempts'>(name: K): NonNullable<NativeScanner[K]> {
  const found = native()?.[name];
  if (found === undefined) throw new Error(`reading a record's attempts requires the Sense native addon: ${whyAbsent(name)}`);
  return found as NonNullable<NativeScanner[K]>;
}

/** One attempt as the record keeps it: what the section leaves out stays absent. */
function attempt({ attempt, ended, duration, message, frame }: NativeCaseAttempt): Attempt {
  return {
    attempt,
    ended,
    ...(duration == null ? {} : { duration }),
    ...(message == null ? {} : { message }),
    ...(frame == null ? {} : { frame }),
  };
}

/** Whether `section` reads against `index`, the case index beside it: when it does not, attempts were not kept. */
export function attemptsKept(section: Uint8Array | undefined, index: Uint8Array | undefined): boolean {
  return section !== undefined && attemptsAddon('attemptsKept')(section, index);
}

/**
 * Every case of `index` with an attempt past its first, by its row, with each
 * attempt in attempt order; `undefined` when attempts were not kept. An
 * attempt that never settled has no row, so a case whose only row is attempt 2
 * is retried: its first attempt ended without a word.
 */
export function retriedRows(section: Uint8Array | undefined, index: Uint8Array | undefined): readonly { readonly row: number; readonly attempts: readonly Attempt[] }[] | undefined {
  if (section === undefined) return undefined;
  return attemptsAddon('retriedAttempts')(section, index)?.map(({ row, attempts }) => ({ row, attempts: attempts.map(attempt) }));
}

/**
 * The attempts of each of `cases` the section holds, in the order asked and
 * then attempt order; `undefined` when attempts were not kept.
 */
export function keptAttemptsOf(section: Uint8Array | undefined, index: Uint8Array | undefined, cases: readonly string[]): readonly RecordedAttempt[] | undefined {
  if (section === undefined) return undefined;
  return attemptsAddon('attemptsOf')(section, index, [...cases])?.flatMap((named) => named.attempts.map((one) => ({ case: named.case, ...attempt(one) })));
}

/** One run of a lay: its section over its own index, and the cases it ran — those `ran` names, and those of its index whose test file `files` names. */
export type AttemptsRun = NativeAttemptsRun;

/**
 * The attempts section once `runs` are laid over the record's, `prior` over
 * `priorIndex`, as one run, beside `index`, the index written with it.
 *
 * A case a run ran has the attempts it kept, a later run's over an earlier's,
 * and none when it kept none of the case; every other case keeps the
 * record's, and a case `index` no longer holds loses its own. A run that ran
 * no case is skipped. The section says of every case that its attempts were
 * kept, so it is written only when they were: every run that ran a case kept
 * attempts, and the cases none ran come from a record that kept them.
 * `undefined` otherwise, which reads as not kept.
 */
export function layAttempts(prior: Uint8Array | undefined, priorIndex: Uint8Array | undefined, runs: readonly AttemptsRun[], index: Uint8Array): Uint8Array | undefined {
  return attemptsAddon('layAttempts')(prior, priorIndex, [...runs], index) ?? undefined;
}
