# react-hook-form, run 1 after the skill change: the agent's final report

Subject `6a251d1`, plus one setup commit `34edb42`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

## Test quality report for react-hook-form at `34edb42`

**Verdict:** the tests run almost all of the code, and most of the breaks I made were caught. The weak area is boundary values in validation: 8 of my 24 hand-made breaks passed the whole unit suite, and 6 of those are real bugs a user would see. All of the measuring was done without changing anything in this checkout; the working tree is still clean.

### 1. Coverage by layer

| Area | unit (Jest, 2,025 tests) | e2e (Playwright, 38 specs) |
|---|---|---|
| `src/logic`, `src/utils` | 97.6% of regions ran. Sampled for breaks | 71% ran. Coverage only; no breaks tried (see below) |
| hooks and components (`useForm`, `useFieldArray`, `form.tsx`, …) | Ran; tried only through the breaks above | Ran |
| `src/devtools` | Ran, except drag-and-drop (`devTool.tsx` lines 131,141-144) | No suite runs it |
| `src/__typetest__`, `examples/` | Not judged: type-level only (`tsc`), or examples | — |

- Together the two suites ran 94.2% of the regions they load. 381 regions are run only by unit tests and 1 only by e2e.
- e2e was not judged for breaks: it needs the app built and served (`pnpm start`), and the breaking tool only tries small edits under Vitest. So e2e's numbers are coverage only.

### 2. How I chose what to test

I picked core code that a regression would reach users through: `validateField`, `deepEqual` (decides whether a form is "dirty"), `getDirtyFields`, `unset`, `shouldSubscribeByName` (decides which components re-render), and `createFormControl`. This is a sample, not a sweep.

For each I did two things:
- Ran `variance proves`, which breaks whole regions and checks whether the file's own tests notice.
- Made 24 small edits by hand in a throwaway copy (flip a comparison, drop a condition) and ran the **full** unit suite after each.

### 3. Weak spots: breaks every one of the 2,025 tests passed

| # | Break (and what a user would see) | Code that ran it and passed |
|---|---|---|
| 1 | `validateField.ts` line 159 `valueNumber < min` → `<=`. A number exactly equal to `min` would be rejected. | No test passes a value equal to `min`. Only the `max` boundary is pinned (`validateField › return max error`) |
| 2 | `validateField.ts` line 175 week `inputValue > max` → `>=`. Same off-by-one for `<input type="week">`. | `return max error` runs the week branch, but never with the boundary value |
| 3 | `validateField.ts` line 181 time `<` → `<=`. Same off-by-one for `type="time"` `min`. | `return min error` |
| 4 | `validateField.ts` line 266-268 the early `break` in an object of `validate` functions removed. Later validators keep running, and with two failures the *last* message would win instead of the first. | `validate for custom validation`, `return error message when it is defined` |
| 5 | `validateField.ts` line 122 `(isBoolean(inputValue) && !inputValue)` removed. A `required` boolean held as `false` (through a Controller or custom register) would no longer error. | No test in the suite |
| 6 | `deepEqual.ts` line 26 dates compared by day (`toDateString`) instead of `getTime`. Changing only the time of a date field would leave `isDirty` false. | `compare date time object valueOf`, `return true when comparing invalid Date objects` |

The other two breaks that passed are left out because no user would see a difference:
- `valueAsNumber` dropped (`:154`): `+inputValue` gives the same number.
- The null-`max` guard (`:156`): `max` is `undefined` when not set, so `x > undefined` is already false.

### 4. Tests that don't check what their name says (but another test does)

- **Stale-result guard in `validateForm`** (`createFormControl.ts` line 897-903): breaking it passes `createFormControl.test.ts › not validate a field registered again after reset during pending form validation`. That test only resolves the form-level validator with `true`, so a stale *error* result is never tried.
  - It is covered elsewhere. With the whole guard removed, 5 tests in `useForm/reset.test.tsx` and `useForm.test.tsx` fail. Each half of the condition alone is caught too: `reset not resurrect a form level validate error…` and `useForm › ignore an older trigger form-level result…`.
- **`shouldSubscribeByName.test.ts`** has only 2 tests, but all 3 of my breaks there were caught by 4-5 tests in other files.

### 5. Code no test runs

- **`src/fieldArray.tsx` line 52, the exported `<FieldArray render>` component, is never rendered by unit or e2e tests.** The `<FieldArray>` uses in the tests are local helper components with the same name.
- `src/form.tsx` line 129-131: `<Form>` when `fetch` throws (network failure → `onError({ error })`). No suite runs it.
- `createFormControl.ts` line 1529: updating `isValid` on blur in `mode: 'onBlur'`. Only 3 e2e tests run it, so a unit-suite run alone would not catch a regression here.
- Minor: the `_state`/`_names` setters (`:2732`, `:2741`), the fallback in `devtools/panel.tsx` line 34, and `isHTMLElement`'s `!isWeb` branch.

### 6. What is strong

- **Most of my hand breaks were caught:** 16 of 24, often by several tests in several files.
- **Integration tests make up for thin unit files.** Dropping the "remove empty parent" step in `unset` failed 28 tests.
- **Small, exact checks are well pinned:** NaN handling, the `ref` key being skipped when comparing errors, the `__proto__` guard, the `maxLength`/`minLength` boundaries, the date `max` bound, and the exact/prefix subscription rules.
- **Rare cases have their own tests:** sparse arrays, circular references, null-prototype objects.

### 7. What to fix first

1. **`min` boundaries for number, time and week inputs, and the `max` boundary for week** (items 1-3). Add equal-to-bound cases to `validateField.test.tsx`. This is the gap a user would most likely hit.
2. **`required` on a `false` boolean** (item 5) and **first-error-wins for an object of `validate` functions** (item 4).
3. **A date that differs only in time should make the form dirty** (item 6), as a `deepEqual` case.
4. **Render `<FieldArray>` at least once**, and add a `<Form>` test where `fetch` rejects.

The same caveat as section 2: this is a sample of core files, not every file.

I haven't written any tests. Say if you want me to add any of the ones above.
