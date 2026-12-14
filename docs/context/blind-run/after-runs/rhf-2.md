# react-hook-form, run 2 after the skill change: the agent's final report

Subject `6a251d1`, plus one setup commit `34edb42`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

I measured the repo's tests by deliberately breaking code in three of its most important areas and checking whether any test failed. Line coverage is very high: the unit tests run 97.6% of `src/`. But in each of the three areas I broke code that a user would notice and the tests still passed.

### What's covered

| Area | Unit (Jest, 2,025 tests) | End-to-end (Playwright, 38 files) | How far I checked |
|---|---|---|---|
| `src/logic` (validation, form state) | ~98% of code run | runs it, but only from the outside | sampled `validateField.ts` |
| `src/useFieldArray.ts`, `src/form.tsx` | yes | partly (`form.tsx` status-code and network-error paths never run) | sampled |
| `src/utils`, other hooks | ~98% | some | coverage only |
| `src/devtools` | yes (16 regions only one test file reaches) | not at all | coverage only |
| `app/src` (the e2e demo app) | — | 81.5% | not checked: it's a test fixture |
| `examples/`, `src/__typetest__` | — | — | not checked: no suite records them (type tests run through `tsc`) |

Overall, 74 code regions are run by neither suite, and 695 are run by only one of the two.

**How I picked places:** the code a form user depends on most (field validation, the `<Form>` component's submit, removing rows from a field array), favouring code where only one test file stands between a bug and a release. This is a sample, not the whole codebase. The tests run under Jest, so the tool could only break whole branches or functions, not single operators or values. It tried 20 breaks per file; about 50–60 more whole-branch breaks and 70–180 single-value breaks per file weren't tried.

### Weak tests (a break went unnoticed)

1. **`<Form>`: "validate custom status code"** (`src/__tests__/form.test.tsx` line 145).
   - **Break that passed:** I removed the branch at `src/form.tsx` line 123-126 that treats a status rejected by `validateStatus` as an error.
   - **Why it passed:** the test waits for the text `submitFailed`, but that is already on screen before the request finishes (`isSubmitSuccessful` starts out false). So it passes whether the 201 response counts as failure or success.
   - **Other layers:** none. The e2e suite never runs line 124. **This is a gap.**

2. **Object-style `validate` in the default "first error only" mode** (`src/logic/validateField.ts` line 269-271).
   - **Break that passed:** I removed the `break` that stops at the first failing validator, and "validate for custom validation" still passed.
   - **Why it passed:** in every object-style example in that test, only one validator fails. If the `break` is removed, the later validators still run, and the reported error becomes the last failure instead of the first.
   - **Other layers:** that test is the only one in any suite that runs line 270. **This is a gap.**

3. **Browser native validation messages with object-style `validate`** (`validateField.ts` line 285-287).
   - **Break that passed:** I removed the `setCustomValidity` call, and all 3 tests that run that line passed. In first-error mode the function then returns at line 301 without ever setting the browser's validation message.
   - **Other layers:** the e2e suite never runs it. **This is a gap.**

4. **A required field whose value is `0`.** Across 583 recorded unit-test calls to `validateField`, the value 0 was never passed in. The required check at `validateField.ts` line 115-123 (with `isEmpty` at line 85) must treat 0 as filled in, and nothing guards that. **This is a gap.**

5. **`useFieldArray`'s re-validation after removing a row** (`src/useFieldArray.ts` line 435-470).
   - **Break that passed:** I skipped that whole block, and all 9 tests in `remove.test.tsx` that run it passed.
   - **Why:** for example, the "not validate the nested field arrays of a removed row" test only checks that submit succeeds, and submit runs its own full validation anyway.
   - **Other layers:** 21 other unit tests run that block, mostly in `useFieldArray.test.tsx`. I didn't break it under them, so whether they catch it is unknown.

6. **`<Form>` with a function `action` that throws** (`form.test.tsx` line 736). The test checks that `onError` is called, but not that the `root.server` error is set. Removing that step (`form.tsx` line 163-166) survives this test; the HTTP-error test catches it.

### Code no test runs

- `src/form.tsx` line 129-132: when `fetch` itself throws (a network failure), the `onError({ error })` call and the `root.server` error. Neither suite runs it.
- `src/logic/createFormControl.ts` line 2731-2742: the `_state` setter and the `_names` getter/setter. No unit or e2e test runs them; this is internal plumbing.
- `src/logic/createFormControl.ts` line 947: the last `return true` of form-level validation. Probably unreachable.

### What held up

- Content-type handling in `<Form>` (JSON, URL-encoded, multipart, plain text): every branch skip I tried failed at least one of the parameterised tests.
- `validateField`'s min/max checks for numbers, dates, times and weeks: skipping any of them failed the tests. The "always run this branch" breaks that survived give the same result as the real code, so they don't count against the tests.
- The canary check worked for both component files (making the code throw failed the tests), so the surviving breaks above are genuinely unnoticed rather than unreached.
- One test failed while I recorded the unit suite with tracing on. A clean full run passed all 2,025 tests, and the failure's details were overwritten by that run, so it's a possibly flaky test I couldn't identify.

### What to fix first

1. Rewrite "validate custom status code" so it waits until `fetch` has resolved before checking `submitFailed`, and also check that `root.server` is set.
2. Add a test with two failing object-style validators in first-error mode, asserting the first validator's error and that the second isn't called.
3. Add a native-validation test with object-style `validate` that checks `setCustomValidity` receives the message.
4. Add a required field with value `0` (no error) and a `<Form>` whose `fetch` rejects (`onError` called with the error).

I didn't change any files. My recording runs did rewrite the unit suite's record of the last run; it's back to a clean run at HEAD. I can write any of these tests if you want.
