# swr, run 1 after the skill change: the agent's final report

Subject `8148ef0`, plus one setup commit `84d3bb8`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

### How good are SWR's tests?

On line coverage they look excellent: the Jest unit suite runs 95.9% of the regions in `src/`, and every range I checked in the core files was run by two or more tests. Coverage only shows that code ran, though, not that a test would notice it broken. So I broke code in seven core files plus three follow-up test files, about 200 breaks. Most were caught, but each core file had at least one break that every test running it missed. In a few places a test is effectively empty.

#### Which layers were judged

| Layer | Status |
|---|---|
| Unit / integration (`jest`, 36 files in `test/`) | **Judged.** Recorded at HEAD (`84d3bb8`), 95.9% of `src` regions ran. |
| Build tests (`test:build`, the same tests run against `dist/`) | Not judged separately. It is the same test code pointed at built output. |
| End-to-end (`test:e2e`, Playwright, 13 specs) | **Not judged.** It isn't set up for measurement. |
| Type tests (`test-typing`, `tsc`) | Not judged. They are compile-time checks, so breaking code at runtime doesn't apply. |
| `examples/` folders | No tests. They are demos, not library code. |

Code no test runs is only type files and the server-only entry points (`*.react-server.ts`, `server-preload.ts`), which the e2e suite may cover. No product logic in `src` goes completely untested.

**How I chose what to check.** This is a sample, not every file. I took the files that carry each entry point's own behaviour: `use-swr.ts`, `mutate.ts`, `cache.ts`, `preload.ts`, `infinite`, `mutation` and `subscription`. I checked each against its nearest test file. Wherever a break went unnoticed, I checked whether another test file caught it. One limit: under Jest the tool removes or forces whole branches; it cannot change single conditions or values, so subtle bugs are under-sampled.

#### Weak tests (a defect would get through)

1. **`test/use-swr-local-mutation.test.tsx` line 328 "globalMutate should return undefined if the key is serialized to ''"** — this test asserts nothing. Its two `expect(...).resolves` / `.rejects` calls are neither awaited nor returned, so it passes whatever `mutate` does. Even when `mutate.ts` was made to throw, it still passed.
2. **`test/use-swr-remote-mutation.test.tsx` line 835 "should error if no mutator is given"** — I deleted the guard at `src/mutation/index.ts` line 52-54 (the "missing fetcher" error) and the test still passed. It only checks that *something* rejected, and calling `null` throws a `TypeError` anyway. The error message and the resulting `error` state are never checked.
3. **Reset during a failing mutation is never tested** (`src/mutation/index.ts` line 95-103). I forced the "this mutation was discarded" check always true, and all 5 error tests still passed. The only reset test (`:766`) uses a mutation that succeeds. A discarded mutation that later fails could still show and throw its error, and nothing would notice. No other test file covers this. **Gap.**
4. **Tag bookkeeping** (`src/_internal/utils/cache.ts` line 67, `if (!keys.size) delete tagKeys[tag]`). I removed that check in both directions and all 6 tests in `use-swr-tags.test.tsx` that run it still passed. If it always deletes, two keys sharing a tag break: when one key changes its tags, `revalidateTag` stops refreshing the other. No test re-tags one key while another key shares the tag. **Gap**, in the newest feature (commit `21e826a`). Separately, many breaks in `registerTags` and `revalidateTag` made tests hang instead of fail, so I couldn't judge those breaks.
5. **`test/use-swr-infinite.test.tsx` line 869 "setSize should only accept number"** survived the guard at `src/infinite/index.ts` line 297 being both removed and forced. Its `findByText('size:1')` checks run right after the click and match the size that was already on screen, so they pass before the click has had any effect.
6. **Race handling for mutations started during another mutation** (`src/_internal/utils/mutate.ts` line 176, `if (isError) throw error`). I removed it and also forced it; both tests that run it ("ignore in flight mutation error…", "not revert to optimistic data…") passed both times. Neither checks what the earlier, superseded `mutate()` call resolves or rejects with.
7. **`mutate(key)` with no data** (`mutate.ts` line 119-122, revalidate instead of writing). I removed this branch and none of the 7 local-mutation tests that run it failed. I did not check other test files for this one.

#### What is strong

- **Subscription:** almost every break failed a test; the only survivors were breaks that changed nothing a test could see.
- **Preload:** the middleware and the dedupe guard were caught.
- **Unload:** the tests in `use-swr-unload.test.tsx` caught the unload-time revalidation that the tag tests missed.
- **Mutation getters and `reset`:** `data`, `error`, `isMutating` and `reset` were all caught.
- **Revalidation:** `onDiscarded` handling and the `isPaused` / `isValidating` branches were caught by `use-swr-config-callbacks.test.tsx` and `use-swr-revalidate.test.tsx`.

These results are for the breaks I tried, not proof that whole files are sound. In a few runs the tool's built-in self-check ("canary") flagged problems: some tests passed even with the code made to throw, and some runs left no result for some tests. So survivors 4–7 rest on my reading of the source.

#### What to fix first

1. Add `await` to the two floating assertions at `use-swr-local-mutation.test.tsx` line 330 and `:334` (item 1).
2. Add a test for a reset during a failing remote mutation (item 3).
3. Add a tag test with two keys sharing a tag where one key re-tags (item 4).
4. Make the "missing fetcher" test check the error message (item 2), and make the `setSize` test wait until the update has happened before checking `size:1` (item 5).

I measured only and changed no files; the git status is still clean. I can write any of these tests if you'd like.
