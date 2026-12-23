/** The test files a recorded run failed, as the addon's `recorded_failures.rs` reads them. */

// compass: variance-authority.reach

/** A file the runs at a record's commit landed; `cases` absent when one ran the whole file or did not name what it laid. */
export interface NativeLandedFile {
  readonly file: string;
  readonly cases?: string[];
}

/** A file the run did not finish; `read` absent where the record holds nothing it loaded. */
export interface NativeFailedFile {
  readonly file: string;
  readonly cases: readonly string[];
  readonly unsure: boolean;
  readonly read?: readonly string[];
}

export interface NativeRecordedFailures {
  /**
   * The files of the record at `recording` that `landed` names and that did not finish, and the ones that
   * did, each in code-unit order. `landed` absent leaves every file, with no case the run's own.
   */
  recordedFailuresOf?(recording: string, landed?: NativeLandedFile[]): { readonly failures: readonly NativeFailedFile[]; readonly beside: readonly string[] };
}
