/** The addon's answer to which tests a changed text governs (`governed_tests.rs`). */

// compass: variance-authority.reach

/** Names as the recording's ids: `tests[at]` is a test row governed by `names[at]`. */
export interface NativeGovernedNames {
  readonly tests: Uint32Array;
  readonly names: Uint32Array;
  /** The names any test holds. */
  readonly matched: Uint32Array;
  /** Those every test that holds them ran over as they are now. */
  readonly over: Uint32Array;
}

export interface NativeGovernedTests {
  /** Whether only the tests that declared a changed file answer for it: it has `lines` changed ranges and `rows` rows. */
  declaredAlone?(lines: number, rows: number): boolean;
  /** The tests the `wanted` names govern, read from the recording's columns; `now[at]` is the digest of the text `wanted[at]` holds, absent where nobody says. */
  governedTests?(
    paths: Uint32Array,
    complete: Uint8Array,
    offsets: Uint32Array,
    names: Uint32Array,
    digests: Uint32Array,
    wanted: number[],
    now: (number | undefined)[],
  ): NativeGovernedNames;
}
