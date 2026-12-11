# swr, run 2 after the skill change: the agent's final report

Subject `8148ef0`, plus one setup commit `84d3bb8`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

## Test quality report for SWR

The unit tests run almost all of the library's code, but running code isn't the same as checking it. I sampled six core modules and made 10 deliberate breaks to the source by hand. Half of them still passed all 402 unit tests. The most serious gap: nothing checks that `refreshInterval` pauses when the page is hidden, the browser is offline, or the last request errored.

The repository was left unchanged. The deliberate breaks were made in a separate copy of the code, which I deleted afterwards, and the checkout is clean.

### 1. Which test layers I could judge

| Layer | Status |
|---|---|
| **Unit** (Jest, 36 files, 402 tests) | **Judged.** It has a record at `HEAD`. It runs 541 of the 558 regions of library code it loads (97%). |
| **E2E** (Playwright, 14 specs in `test/e2e`) | **Not judged.** It isn't wired to record coverage, and it needs a built site. |
| **Types** (`test/type`, run by `tsc`) | **Not judged.** These are compile-time checks with nothing to run. |
| `examples/*` | Not judged. No tests exist there. |

Each `src/` package (`_internal`, `index`, `infinite`, `mutation`, `subscription`, `immutable`) is run by the unit layer alone, so no other layer backs it up.

### 2. Code no test ran (10 regions)

- **`src/index/use-swr.ts`:** lines 93, 508–510 (a tag function that throws), 534–540 (the React 17 path), 592–594 and 766–768.
- **`src/_internal/utils/cache.ts` line 135:** clearing `PRELOAD` during `unload`.
- **`src/mutation/state.ts` line 7-9:** the legacy-React `startTransition` fallback.

Most of these only run on React 17 or in rare error paths. The unload clearing at `use-swr.ts` line 766-768 and `cache.ts` line 135 does matter to users.

### 3. How I chose what to check

I picked the modules where most code is run by only a single test file: `use-swr.ts`, `infinite`, `subscription`, `cache.ts`, `mutation` and `mutate.ts`. For each, I ran the tool that breaks code automatically (`variance proves`) against its main test file.

Under Jest that tool only removes or forces whole blocks of code; it doesn't make small edits like changing one condition. Its built-in sanity check also failed for `cache`, `mutate` and `mutation`, so I didn't count its "the tests still passed" results there. Instead, I made 10 small breaks by hand and ran the **full** unit suite against each.

### 4. Weak tests: the code was broken and every unit test still passed

| Break | What a user would see | Evidence |
|---|---|---|
| **`use-swr.ts` line 914-917**: let `refreshInterval` fire even when the page is hidden, offline, or in error | Polling keeps running in background tabs and keeps hammering a failing endpoint | **Gap.** No test uses `refreshWhenHidden`, `refreshWhenOffline` or `isVisible`. None of the 14 refresh tests covers these cases. |
| **`cache.ts` line 78-80**: stop deleting a key's tag list when its tags become empty | A key tagged A, then given no tags, then tagged B: the next tag update fails, and the error is silently swallowed at `use-swr.ts` line 508. Revalidating tag B then misses that key. | **Gap** in `use-swr-tags.test.tsx`. |
| **`mutation/index.ts` line 52-54**: remove the "missing fetcher" error | `trigger()` still fails, but with a generic "is not a function" error instead of the library's own message | **Weak test:** `use-swr-remote-mutation.test.tsx` › *should error if no mutator is given* only checks that the error handler was called (`:853`), not which error it got. |
| `infinite/index.ts` line 297: remove the check that `setSize` got a number | `setSize('2')` triggers an extra revalidation | `use-swr-infinite.test.tsx` › *setSize should only accept number* only checks the text on screen. This may be close to harmless. |
| `use-swr.ts` line 498-499: remove the `!requestStarted` guard | A hook that didn't start a deduplicated request registers tags anyway | Possibly harmless; I didn't confirm what a user would see. |

**A test that checks nothing:** `use-swr-local-mutation.test.tsx` line 328 (*globalMutate should return undefined if the key is serialized to ""*). Its `expect(...).resolves` and `.rejects` calls are never awaited or returned, so the test passes whatever the code does. Removing the `if (!key) return` at `mutate.ts` line 93 didn't fail it. Only *should get bound mutate from useSWR* caught that break.

### 5. What is strong

These are the breaks that failed tests. A few caught breaks show those spots are well checked, not that the whole file is sound.

- **`subscription`:** almost every block break failed a test, including deduplication and reference-count cleanup. My break of the per-cache storage failed two tests.
- **`mutate.ts`:** the optimistic-update, rollback and `populateCache` paths failed 12–15 of 15 tests each.
- **The focus throttle** failed *focusThrottleInterval should be stateful*.
- **Ignoring `revalidateOnFocus: false`** failed only the two `immutable` tests, not anything in `use-swr-focus`.
- **Replacing a key's tags** failed *replaces a key's tag associations after a later fetch*.

### 6. What to fix first

1. **Refresh pausing.** Add tests for `refreshInterval` with `refreshWhenHidden: false`, `refreshWhenOffline: false`, and a fetch that errored. A defect here costs users the most: background polling and repeated hits on failing endpoints.
2. **Fix `use-swr-local-mutation.test.tsx` line 328.** `await` both assertions, or make the test `async` and return them.
3. **Tags.** Add a test that sets tags to A, then none, then B, and checks that revalidating tag B reaches the key.
4. **Check error messages** in *should error if no mutator is given*, and in the matching missing-key test.
5. **Record the E2E layer.** It's currently the only check on server rendering, streaming and server preloading, and none of it was measured.

I didn't check which input values no test supplies; that needs a separate per-test recording run. I can do that next, or write the tests above, if you'd like.
