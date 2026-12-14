# actual, run 2 after the skill change: the agent's final report

Subject `10a8b34`, plus one setup commit `e0d35e7`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

I've measured the test quality. In short: almost all tests run their code, but at every place I checked, tests stayed green when I broke behaviour a user would notice. Line coverage is 53% across 39,234 regions, and that number overstates how much is actually checked.

**How I measured.** All 11 recorded suites were current at HEAD. For each package I picked the files that carry its own behaviour and are tested by only one test file. Then I ran `variance proves`, which breaks code on purpose and records which tests notice. This was a sample of 7 places, not the whole project. No tracked files were changed.

### Coverage by package and layer

| Package | Unit | e2e | Verdict |
|---|---|---|---|
| loot-core (money logic) | 62% | does not load server code | sampled: rules, schedules, goal templates, bank sync |
| desktop-client | 31% | 42% | coverage only; break test couldn't run* |
| api | 40% | – | coverage only; break test couldn't run* |
| cli | 51% | – | sampled: `output.ts` |
| crdt | 66% | – | sampled: `merkle.ts` |
| component-library | 21% | – | sampled: `date-range-picker/util.ts` |
| desktop-electron | 14% | its own e2e isn't recorded | not judged |
| eslint-plugin-actual | 5% | – | not judged: 13 rule tests exist, but no rule file is loaded in the record |
| **sync-server** | – | – | **not judged: 35 test files, but no suite is declared in `variance.config.json`** |
| docs, mobile-client, plugins-service | – | – | no tests ran |

\* The break test runs several copies of a suite at once. The api tests all write to one on-disk SQLite budget (they failed with "database is locked" or "malformed"). The web suite's vite config rewrites `public/data/migrations` when it loads (`ENOTEMPTY`). So those layers could not confirm or rule out anything below.

The e2e suite never loads `loot-core/src/server`, so no browser test can cover a server-logic gap.

### Weak tests (I read the code for each and checked which suites run the line)

1. **Goal templates: existing budgeted money is never checked.** In `goal-template.ts` line 303-305, `if (!isGoalOnly()) availBudget += budgeted;` can be deleted or forced on, and all 14 tests that run it still pass. Lines 390-391 can drop the `goal`/`longGoal` written to the budget, and 9 tests pass, so they assert only `budgeted`. The api suite also runs these lines, but couldn't be asked.
2. **Bank sync: opening balance and request.**
   - The initial-sync opening balance for Enable Banking, Pluggy, Akahu and a custom starting balance (`sync.ts` line 1167-1200) is run by no test. Only SimpleFin's is.
   - Removing `startDate` or `X-ACTUAL-TOKEN` from the SimpleFin request (`sync.ts` line 207-210) survives 6 tests.
   - Skipping the block that adds error-only accounts (`sync.ts` line 250-267) survives *"propagates ACCOUNT_MISSING error from SimpleFin response errors"*, the test named for exactly that.
   - Two Enable Banking tests (*"tells the server whether to fetch pending transactions…"*) still pass when `sync.ts` throws. They check the request and catch the failure.
3. **Schedules: a duplicate auto-post would go unnoticed.**
   - `hasTransactionForSchedule` (`app.ts` line 646-652) can return nothing and all 5 catch-up tests pass. *"continues auto-post catch-up after an already paid occurrence"* only marks the *first* occurrence as paid, and that path never calls the function.
   - Forcing `schedule._date < currentDay()` (`app.ts` line 810) true survives. So no test covers "paid today", where a one-time schedule should not be marked completed yet.
4. **Rules.**
   - Negating the oldest-date test or changing the 180-day learning window (`transaction-rules.ts` line 1032-1051) survives all 10 "Learning categories" tests.
   - Skipping the whole date-condition branch of `conditionsToAQL` (`:624-675`) survives *"transactions can be queried by rule"*.
5. **cli `output.ts`.** 56 of 102 breaks survived at least one test, including both directions of the empty-array CSV branch (`:104`).

### What is strong

- **crdt `merkle.ts`:** almost every surviving break I read was an equivalent mutant. For example, `keys.sort` is a no-op because `Object.keys` already orders integer-like keys, and `<` to `<=` at `:112` reads `undefined` and exits the loop.
- The break test confirmed that every sampled place except `sync.ts` has tests that actually reach the code and fail when it throws.
- Most whole-function breaks failed tests in rules, schedules and goal templates. That only shows the code runs, though. Precise checks are what's thin.

### What to do first

1. Tests for the opening balance on the non-SimpleFin bank providers, and for the SimpleFin request's `startDate`. A wrong opening balance or sync window corrupts account balances silently.
2. A catch-up test where a *later* occurrence already has a transaction, so a duplicate auto-post would fail it.
3. In goal-template tests, use a non-zero existing `budgeted` and assert on the written `goal`.
4. Declare `sync-server` as a suite, and make the api tests use their own temp DB so they can be measured.

I haven't written or changed any tests. The full break-test results are in `scratchpad/proves/*.txt`. Tell me which gap to close first and I'll start from a failing test.
