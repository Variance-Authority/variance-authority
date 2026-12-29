/** A recorded suite's selection, as the addon answers it (`native/src/select_napi.rs`). */

export interface SelectionAsked {
  readonly root: string;
  readonly suite?: string;
  /** The record a caller named. */
  readonly execution?: string;
  /** Where the caller found the suite's record, when it looks for shared ones itself. */
  readonly located?: string;
  /** The patch to read as the change, in place of the checkout's. */
  readonly patch?: string;
  readonly since?: string;
  /** The hops asked for, as `--at-distance` spells them. */
  readonly atDistance?: string;
  readonly noGit: boolean;
}

export interface NativeSelection {
  /** The selection as JSON and the notes printed beside it, or nothing where the record cannot be read natively. */
  selectRecorded?(asked: SelectionAsked): { answer: string; notes: string } | null;
}
