# this repository, run 1 after the skill change: the agent's final report

Subject `64645301b`, plus one setup commit `ee373cfae`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

## Test quality report for variance-authority

Overall, the tests run almost all of the code, and where they were checked properly, most deliberate breaks were caught. But they often run code without checking what it produces. Every file I could fully judge has code that can be broken without any test failing.

Nothing in the working tree changed. The unit, integration and chromium records were fetched from the main branch's shared record at `64645301`, one commit behind HEAD.

### 1. What each layer runs

| | Share of code regions run |
|---|---|
| Any suite | 91.0% (45,256 of 49,727) |
| unit | 87.2% |
| integration | 20.5% |
| chromium (browser) | 17.5% |
| site, site-job | **Not judged**: no record exists, and they aren't set up to share one |

- **Most code has one kind of test only.** 30,455 regions are run by a single layer, and 28,582 of those by unit tests alone.
- **About 30% of the code is covered by accident.** It runs only under other packages' tests, never under its own package's tests. For example, 1,303 regions of `sense` run only under `cli` tests.
- **Weakest packages by own-test coverage:** `storybook` 56.9% (43% of it nothing runs), `vitest-browser` 71.2%, `editors` 71.4%, `route-collector` 72.2% (unit tests reach only 21.8%), `eyes` 77.7%, `dom` 79.2% and `playwright-test` 79.3%. Most other packages are between 85% and 98%.
- **70 files (729 regions) appear in no suite's record.** The largest are:
  - `sense/src/test-selection/`: `jest-setup.cts`, `journey.ts`, `journey-parts.ts`, `runner.ts`
  - `storybook/src/show-story.ts`
  - `help/src/bin.ts`
  - `route-collector/src/page-agent.ts`

  Most of these probably run inside processes or pages that the tests start, and the record can't see those. So this means "not seen", not necessarily "untested".
- **One stopped test blurs the unit record.** `packages/cli/src/commands/ask-symbol-line.test.ts > variance ask symbol --line > says the recording does not open…` stops partway. That leaves unknown spots across many files, where the record can't say whether a line went untested.

### 2. How I picked the sample

In `core`, `sense` and `png`, I took files whose code is run by only one test file, then ran `proves` on each one. `proves` deliberately breaks the code in small ways and records whether any test fails. This was a sample of six files. `cli`, `tribunal`, `store` and the browser layer were not looked at closely.

### 3. Would the tests notice the code broken?

| File | Fine breaks caught by some test | Breaks no test noticed |
|---|---|---|
| `core/relate/merkle.ts` | 71 | 17 |
| `core/compare/value.ts` | 36 | 11 |
| `core/judge/locale.ts` | 72 | 28 |
| `sense/test-selection/deviation.ts` | 99 | 24 |
| `sense/story/compare.ts` | **Not judged** | |
| `png/change.ts` | **Not judged** | |

The last two failed `proves`' own sanity check, so their results can't be trusted:
- In `story/compare.ts`, 9 tests still passed even with the whole module made to throw.
- In `png/change.ts`, the check run left no record of how several tests ended. I ran some `proves` jobs at the same time, which may have caused this.

#### Weak tests

These are confirmed: I read each code region, and the break changes something a caller would see.

1. **`judge/locale.ts` line 173-178: the "largest growth" pick.**
   - **Break:** forcing `if (expansion === undefined || ratio > expansion.ratio)` to always be true, so the last element measured wins instead of the largest.
   - **Survived:** `locale.test.ts` line 169 "reports the largest growth and whose it is", which has only one element that grows.
   - **Other layers:** the browser test `cases/incumbent-case/src/locale.chromium.test.ts` line 136 only prints the expansion and never asserts on it. **Gap.**
2. **`judge/locale.ts` line 290-294: the strings checked for missing translations.**
   - **Break:** dropping the accessible-name, description or translatable-attribute pairs from the check. All 12 unit tests that run this code still pass.
   - **Other layers:** the browser test `locale.chromium.test.ts` line 115 ("including the one that is not text") probably covers the `title` attribute, but I didn't run `proves` against it. Accessible name and description are a **gap**.
3. **`judge/locale.ts line 312-316, 330-338`: what a finding contains.**
   - **Break:** removing a finding's `path`, `where` or `owners`, or the `describe()`/`clip()` text. All three tests that build findings still pass.
   - Lower severity: this is report content, not a wrong verdict.
4. **`compare/value.ts` line 88-92: the order of reported changes.**
   - The code comment says this ordering reaches a report.
   - **Break:** the sort function returning nothing, a negated condition, or `<` changed to `<=`. All 3 unit tests that run it still pass, including `value.test.ts` line 30, which only checks `toHaveLength(4001)`.
   - No other layer runs this line. **Gap.**
5. **`sense/test-selection/deviation.ts` line 176-180 and `61-63`.**
   - **Break:** `sameTests()`, which combines tests when two code blocks tie on size, can be broken completely. The size-boundary comparisons can also be changed. The file has only 2 unit tests and none notices.
   - `vitest.integration.test.ts` line 327 also runs this line, but I didn't run `proves` against it.

**Likely, but not checked by hand:** `relate/merkle.ts` `condense()` (the cycle detection, lines 270-279). Breaking which nodes are grouped as one cycle goes unnoticed by all 11 tests. The cycle test at `merkle.test.ts` line 150 checks that two files have the same digest (fingerprint). It would still pass if both digests were `undefined`, because it never checks that a digest exists.

#### What is strong

- `merkle.ts` `driftedBetween` and the edge filter in `closureOf`: most fine breaks were caught, at specific assertion lines.
- `value.ts` `kindOf`, `parse`, `walk` and how changes are recorded: 7–8 of 9 tests catch breaks there.
- The refusal paths (comparing different dialects, recipes or subjects) are each held by a test.

This shows that those particular breaks were caught. It doesn't show those files are sound overall.

### 4. Not asked

- **Inputs no test hands over:** I didn't check this; it needs per-test recordings ("stories") first.
- **Cross-layer checks:** For the browser layer I only read the test source. I didn't run `proves` against chromium or integration tests.

### What to do first

1. Add a locale test with two elements that both grow, the smaller one measured last.
2. Add locale tests for an untranslated accessible name and description.
3. Assert the order of changes `compareValues` returns, with at least three changes at different positions.
4. In the merkle cycle test, assert the digest is defined and differs from those of files outside the cycle.
5. Fix or quarantine the stopped `ask-symbol-line` test, so the unit record stops showing unknown spots.
6. Rerun `proves` on `story/compare.ts` and `png/change.ts` one at a time, to get usable results for them.

I haven't written any tests. Say if you want me to start on these.
