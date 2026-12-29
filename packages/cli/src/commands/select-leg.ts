/**
 * `--at-distance`: the part of a selection a given number of import hops from
 * the change, as a command line or a seam's `VARIANCE_AUTHORITY_AT_DISTANCE`
 * spells it. The native selection makes the cut (ADR-0062).
 */

import {
  atDistance,
  distanceRange,
  type TestDistance,
} from '@variance-authority/sense/narrowing';
import { OperatorError } from '../exit.js';

/**
 * Read `--at-distance`, or say what it should have been.
 *
 * The same spelling `atDistance` ranges over — `0-3`, `2`, `3-` — because the
 * flag is named after the quantity and the quantity is hop counts. A typo is
 * refused rather than read as one distance: `0-e` narrowing silently to zero
 * hops would answer *nothing is near* about a line six tests reach. Read here
 * rather than by the parser, so only the commands that take the flag load the
 * selection library that owns the spelling.
 */
export function parseAtDistance(raw: string | undefined): { readonly from: number; readonly to: number } | undefined {
  if (raw === undefined) return undefined;
  const range = distanceRange(raw);
  if (range === undefined) {
    throw new OperatorError(
      `--at-distance takes hop counts — \`0-3\`, \`2\`, or \`3-\` for three and beyond — not ` +
        `\`${raw}\`.`,
    );
  }
  return range;
}

/** The nearer tests a leg from `from` hops also runs: those `unrun` holds, which the run landed at HEAD left standing. */
export function overdueOf(measured: readonly TestDistance[], from: number, unrun: ReadonlySet<string>): readonly string[] {
  return from === 0 ? [] : atDistance(measured, 0, from - 1).filter((test) => unrun.has(test));
}

/** The hops `--at-distance` asked for. An open end is `Number.MAX_SAFE_INTEGER`, as `distanceRange` reads it. */
export interface Leg {
  readonly from: number;
  readonly to: number;
  /**
   * Where the leg was asked: `environment` when a seam read it from
   * `VARIANCE_AUTHORITY_AT_DISTANCE`, so the notes name that variable rather
   * than a flag the run has no command line for. The `--at-distance` flag when absent.
   */
  readonly by?: 'environment';
  /**
   * The legs are the waves of one shard, which read one record or cut one
   * handed reading: a leg that starts past 0 hops runs only what the record
   * placed in it, so no file runs in two waves (`TestSelection.only`).
   */
  readonly partition?: true;
  /**
   * The hops every wave of this shard runs, as the run's orchestrator priced
   * them: each wave places their files as one and keeps its own, so the waves
   * together take one part. Absent, a wave is placed alone.
   */
  readonly placing?: { readonly from: number; readonly to: number };
}
