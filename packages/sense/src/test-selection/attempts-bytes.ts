/**
 * The bytes of the `cases.attempts` section, for a reader without the addon.
 *
 * The addon lays the section and says whether one is kept
 * (`native/src/record_attempts.rs`); this reads the same layout, and
 * `attempts-bytes.test.ts` holds the two to one verdict.
 */

// compass: variance-authority.reach

import { decompress } from './column-codec.js';
import type { RecordedAttempt } from './attempts-record.js';

/** The layout `encode` in `record_attempts.rs` writes. */
const VERSION = 2;

/**
 * Each case's attempts at its row of an index of `cases` rows, null where the
 * runner reported none; undefined where the section does not read against that
 * index: another layout, another length, damage.
 */
export function decodeAttempts(section: Uint8Array, cases: number): readonly (readonly Omit<RecordedAttempt, 'case'>[] | null)[] | undefined {
  try {
    const { version, cases: rows } = JSON.parse(new TextDecoder().decode(decompress(section))) as { readonly version: number; readonly cases: readonly (readonly Omit<RecordedAttempt, 'case'>[] | null)[] };
    if (version !== VERSION || rows.length !== cases) return undefined;
    return rows.some((attempts) => attempts?.some(({ attempt }) => attempt < 1)) ? undefined : rows;
  } catch {
    return undefined;
  }
}
