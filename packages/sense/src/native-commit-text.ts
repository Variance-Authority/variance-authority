/**
 * Files at commits, as the addon's `commit_text.rs` answers them: many together
 * as columns, or one at a time from the `git cat-file --batch` left open; and
 * the texts a recording was cut from, as `recorded_text.rs` finds them, and how
 * a change's lines are asked of git, as `text_diff.rs` asks.
 */

/** `asked[commit[at]]` holds `file[at]` as `text[at]`; beside them what git could not read, and why. */
export interface NativeTextColumns {
  commit: number[];
  file: string[];
  text: string[];
  refusedCommit: number[];
  refusedFile: string[];
  refused: string[];
}

/** How a recording holds `files[file[at]]`, a file it did not instrument left out: `recorded`, `mapped` from `text[at]` by the `-U0` hunks `diff[at]`, or `stale`. */
export interface NativeRecordedDiffs {
  commit?: string;
  file: number[];
  frame: string[];
  text: string[];
  diff: string[];
}

export interface NativeCommitTexts {
  /** `paths[at]` at `commits[at]` as columns: a path the commit does not hold left out, one git could not read refused with git's reason; throws when git answers nothing. */
  textsAt?(root: string, commits: string[], paths: string[][]): NativeTextColumns;
  /** One path at one commit from a `git cat-file --batch` left open, `null` a path the commit does not hold; throws git's reason for one it could not read. */
  textAt?(root: string, commit: string, file: string): string | null;
  /** In a partial clone, fetches the blobs `commit` names at `files` in one request. */
  fetchTextsAt?(root: string, commit: string, files: string[]): void;
  /** `textsAt`'s listing without the bodies: each path's blob name, `git:<object>`, in the same columns. */
  blobsAt?(root: string, commits: string[], paths: string[][]): NativeTextColumns;
  /** Why `commit` cannot be read here when this checkout's object store does not hold it, with the fetch that brings it. */
  commitAbsent?(root: string, commit: string): string | null;
  /** The text the recording at `snapshot` was cut from for each of `files`, found at its commit, and the hunks from it to `held[at]`; throws git's reason when it refused the commit. */
  recordedDiffs?(root: string, snapshot: string, files: string[], held: string[]): NativeRecordedDiffs;
  /** Whether every row of a file, naming `digests`, was cut from the recorded commit's text, `committed` its digest. */
  cutFromText?(digests: string[], committed: string): boolean;
  /** The `-U0` hunks from `before[at]` to `after[at]`, empty where they are equal and `null` where they differ and git wrote no line of it, from one git process. */
  diffTextPairs?(before: string[], after: string[]): (string | null)[];
  /** `diffTextPairs` for a caller that charges what it cannot see: `null` for each two that differ where git could not compare them either. */
  textPairChanges?(before: string[], after: string[]): (string | null)[];
  /** `base` under the diff whose hunk `at[i]` takes `count[i]` old lines and writes `lines[i]`; `null` when the diff was written against another text. */
  patchedText?(base: string, at: number[], count: number[], lines: string[][]): string | null;
  /** What a change leaves of a file the commit holds as `held`, or that it adds, under the diff `patchedText` takes, and that text's digest; `null` when the commit does not hold it and the change does not add it, or the diff was written against another text. */
  arrivedText?(held: string | undefined, added: boolean, at: number[], count: number[], lines: string[][]): { text: string; digest: string } | null;
  /** The digest a text read from a file is known by; `null` when its bytes were not all text. */
  decodedDigest?(text: string): string | null;
  /** Git's options for the patch every reading of a change takes. */
  patchOptions?(): string[];
  /** Each untracked file's diff from nothing, its header alone where git shows none. */
  newFileDiffs?(root: string, files: string[]): string[];
}
