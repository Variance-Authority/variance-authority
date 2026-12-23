/** The test files a recorded run did not finish, as the addon's `recorded_failures.rs` reads them. */

// compass: variance-authority.reach

/** A file the runs at a record's commit landed; `cases` absent when one ran the whole file or did not name what it laid. */
export interface NativeLandedFile {
  readonly file: string;
  readonly cases?: string[];
}

/** How the run left one case: `ended` absent where no attempt of it was kept, `stopped` where the case index does not say. */
export interface NativeCaseEnd {
  readonly name: string;
  readonly ended?: string;
  readonly stopped?: boolean;
}

/** A file the run did not finish, with the cases the run laid of it; `read` absent where the record holds nothing it loaded. */
export interface NativeUnfinishedFile {
  readonly file: string;
  readonly cases: readonly NativeCaseEnd[];
  readonly read?: readonly string[];
}

export interface NativeRecordedFailures {
  /**
   * The files of the record at `recording` that `landed` names and that did not finish, and the ones that
   * did, each in code-unit order. `landed` absent leaves every file, with no case the run's own. `kept` says whether the
   * record kept attempts at all. When every file finished, the answer is empty and `kept` is false without being read.
   */
  recordedFailuresOf?(recording: string, landed?: NativeLandedFile[]): { readonly unfinished: readonly NativeUnfinishedFile[]; readonly kept: boolean; readonly beside: readonly string[] };
}
