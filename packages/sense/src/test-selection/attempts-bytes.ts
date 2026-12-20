/**
 * The attempts a kept `cases.attempts` section holds, for a reader without the addon.
 *
 * Whether a section is kept is the addon's verdict, `attemptsKept` in
 * `attempts-kept.ts`, and nothing here decides it again: whoever hands the
 * section over has asked.
 */

// compass: variance-authority.reach

import { decompress } from './column-codec.js';
import type { RecordedAttempt } from './attempts-record.js';

/** Each case's attempts at its row of the case index, null where the runner reported none, of a section `attemptsKept` says is kept. */
export function decodeAttempts(section: Uint8Array): readonly (readonly Omit<RecordedAttempt, 'case'>[] | null)[] {
  return (JSON.parse(new TextDecoder().decode(decompress(section))) as { readonly cases: readonly (readonly Omit<RecordedAttempt, 'case'>[] | null)[] }).cases;
}
