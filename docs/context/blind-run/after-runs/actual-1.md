# actual, run 1 after the skill change: the agent's final report

Subject `10a8b34`, plus one setup commit `e0d35e7`. Scored in [after.md](../after.md). The report is as the agent wrote it, with each `file:line` written as `file` line N and a subject path that this repository also has a folder for is prefixed with the subject, so neither is read as a path here.

I measured the tests as a sample. Coverage covers the whole repository; the mutation testing covers four places I picked, so read the mutation numbers as a sample, not a whole-project score. The checkout is unchanged and I wrote no tests.

**Bottom line:** much of the repo has never been run by a test, and some test suites don't measure what they appear to. 47% of the code no test runs. Where tests do run code, the pure algorithms are checked well. The account-sync and budget-template code is run by many tests that would still pass with the code broken.

### 1. What each package's tests run

All 11 configured suites had a recorded run at the current commit.

| Package | Share of its code a test ran | Unit | E2E | Notes |
|---|---|---|---|---|
| loot-core | 68.9% | 62.2% | 0% | Sampled. The e2e tests do reach it, but that part isn't measured. |
| desktop-client | 54.9% | 31.1% | 42.1% | Sampled |
| crdt | 77.4% | 65.6% | – | Sampled |
| cli | 51.3% | 51.3% | – | Not sampled |
| component-library | 44.5% | 20.8% | – | Not sampled |
| api | 40.5% | 40.5% | – | Not sampled |
| ci-actions | 26.2% | 26.2% | – | Not sampled |
| desktop-electron | 14.4% | 14.4% | – | Not sampled |
| eslint-plugin-actual | 5.2% | 5.2% | – | Not sampled |
| **sync-server** | 0% | – | – | **Not measured.** It has vitest tests, but they aren't one of the configured suites. |
| plugins-service, mobile-client, docs | 0% | – | – | No tests, or native iOS/Android tests that aren't measured |

Across all packages, 11,953 regions of code ran in no test, and 16,397 are run by only one kind of test.

### 2. How I picked the places to test

In the outermost test layer of each package, I took files that compute money or sync data and that one test file mostly carries. That gave four places:
- the budget template engine (`category-template-context.ts`)
- bank account sync (`accounts/sync.ts`)
- the CRDT merkle tree (`merkle.ts`)
- the Monte Carlo retirement simulation (`monteCarloSimulation.ts`)

For each, I made small deliberate bugs in the code and checked whether a test failed. A break is "caught" if at least one test fails, and it "survived" if every test still passed.

| Place | Breaks caught | Survived |
|---|---|---|
| CRDT merkle | 56 | 4, both checked and harmless (removed sorts on keys that are already in order) |
| Budget templates | 387 | 99 |
| Bank sync | 319 | 148, plus 52 not tried |
| Monte Carlo | not measured | `vite.config.mts` copies into `public/data` when it loads, and the parallel runs collide (`EEXIST`) |

For both loot-core files, the tool's built-in sanity check couldn't confirm the survivors. Treat those counts as candidates; the gaps below are the ones I read and confirmed.

### 3. Confirmed weak spots

1. **Incremental bank sync: no test checks that transactions are actually imported.** In `sync.ts` line 1252, flipping `importTransactions ? transactions : []` survives. Only one test reaches that line, "does not emit transaction CRDT messages when provider category appears later", and its second sync expects zero new transactions. So a bug that dropped every transaction on every sync after an account's first would pass. The "don't import" preference (`sync-import-transactions-*`) is never set to false in any test, and no other suite runs this line. **Gap.**
2. **"X% of <income category>" templates: no test checks which income category is used.** At `category-template-context.ts` line 852-853, changing `&&`→`||` or `===`→`!==` survives. The test "should calculate percentage of specific income category" (line 622) sets up only one income category, and its mocked `getSheetValue` returns 2000 whatever it is asked for. `15% of Salary` could read the Bonus category and the test would still pass. **Gap.**
3. **GoCardless download request body is unchecked.** At `sync.ts` line 143-154, deleting `startDate`, `accountId`, `requisitionId`, `key` or the auth header survives. The only test that reaches this code checks the error path. **Gap.**
4. **`looselyParseAmount` (`util.ts` line 553, the amount parser used by file import) never gets non-numeric text or an out-of-range amount.** The `null` returns at lines 555 and 560 never run in the core, web or api suites, and file import can hand it those inputs. **Gap.**
5. **Monte Carlo "worst run" ranking:** `rankSimulationsWorstFirst` has no unit test. The e2e tests run it, but never with runs that end on the same balance, so the depletion tie-break (lines 1624-1632) never runs. `getAllocationChange`, which the allocation-preset UI calls, runs in no test layer. **Gap.**

### 4. What is strong

- **CRDT merkle:** every non-trivial break was caught. The two survivors are harmless, because `Object.keys` already returns the `'0'/'1'/'2'` keys in sorted order.
- **Budget templates:** 248 small breaks were caught directly by assertions. For example, changing the month count `12`→`13` (line 715) fails at `category-template-context.test.ts` line 462.
- **Bank sync:** 194 small breaks were caught, mainly in matching and reconciling transactions.

### 5. What to fix first

1. Bank sync: add a test where a sync after the first brings new transactions and they land in the account, plus one with the import preference off (gap 1).
2. Percentage templates: a test with two income categories that return different sheet values (gap 2).
3. sync-server: add it as a configured suite so its tests get measured at all.
4. `looselyParseAmount`: tests for blank, non-numeric and out-of-range amounts (gap 4).
5. Make the web config's copy into `public/data` safe to run in parallel, so the web suite can be mutation-tested.

I can write the tests for any of these if you want.
