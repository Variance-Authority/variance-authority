/** A recorded suite's selection, as the addon answers it (`native/src/select_napi.rs`). */

// compass: variance-authority.reach

/** What a selection is asked for: the checkout, the suite and its record, the change, and how far from it to run. */
export interface SelectionAsked {
  readonly root: string;
  readonly suite?: string;
  /** The record a caller named. */
  readonly execution?: string;
  readonly journey?: Uint8Array;
  /** Where the caller found the suite's record, when it looks for shared ones itself. */
  readonly located?: string;
  /** The patch to read as the change, in place of the checkout's. */
  readonly patch?: string;
  readonly since?: string;
  /** The hops asked for, as `--at-distance` spells them. */
  readonly atDistance?: string;
  /** The environment asked for the hops, so the notes name its variable. */
  readonly environment?: boolean;
  /** Another leg runs what this one leaves. */
  readonly partition?: boolean;
  /** What to say of where `located` came from. */
  readonly source?: string;
  readonly noGit: boolean;
  readonly ci: boolean;
}

/** The selection as JSON and the notes printed beside it, or why there is nothing to select by. */
export type SelectionAnswered =
  | { readonly answer: string; readonly refused?: undefined; readonly probeGap?: true }
  | { readonly answer?: undefined; readonly refused: string };

export interface DistanceBounds {
  readonly from: number;
  readonly to: number;
}

export interface NativeSelection {
  suiteIgnoresNeedingExpressions?(patterns: readonly string[]): readonly (string | null | undefined)[];
  compileSuiteIgnore?(patterns: readonly string[], expressions: readonly (string | null)[]): {
    matches(file: string): boolean;
  };
  cutMeasuredDistance?(distances: readonly { readonly test: string; readonly hops?: number }[], from: number, to: number, outside: boolean): string[];
  overdueMeasuredTests?(distances: readonly { readonly test: string; readonly hops?: number }[], from: number, unrun: readonly string[]): string[];
  parseDistanceRange?(text: string): DistanceBounds | null;
  selectionJourneyConversion?(file: string, patch: string | undefined, since: boolean, atDistance: boolean): {
    readonly needed: boolean;
    readonly refused?: string;
  };
  /** Nothing where the record cannot be read natively. */
  selectRecorded?(asked: SelectionAsked & { readonly ignoreExpressions?: readonly (string | null)[] }): SelectionAnswered | null;
  enteredSelectionLines?(answer: string): readonly {
    readonly file: string;
    readonly ranges: readonly { readonly start: number; readonly end: number }[];
  }[] | null;
  /** An answer given for the hops `0-` as other hops cut it, or nothing where it is no such answer. */
  recutSelection?(answer: string, atDistance: string | DistanceBounds, environment?: boolean, partition?: boolean): string | null;
}
