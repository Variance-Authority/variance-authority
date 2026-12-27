/** Where a test last finished, and whether that run held a text, as `last_run.rs` answers. */

// compass: variance-authority.reach

export interface NativeLastRun {
  /** For each of `tests`, the last run that lists it, as an index into `standing` followed by `landings`, each run its files; `null` for one no run lists. */
  lastFinishedIn?(standing: readonly (readonly string[])[], landings: readonly (readonly string[])[], tests: readonly string[]): (number | null)[];
  /** Whether the text a run names is one of the digests of the text held now; never when the run names `null`, a text it does not know. */
  runHeld?(named: string | null, now: readonly (string | undefined)[]): boolean;
}
