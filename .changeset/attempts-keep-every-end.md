---
"@variance-authority/sense": minor
"@variance-authority/playwright-test": minor
---

The record's `cases.attempts` section keeps how every case ended, as its runner said: a case run once has its one attempt, where it used to have none. A case was retried when it has an attempt past its first, so `variance ask retried-tests` and `variance view`'s history still list only the cases their runner retried. A Playwright attempt is Playwright's outcome, its `status` read against its `expectedStatus`: a `test.fail()` test whose body threw is `passed`, and one expected to fail that passed is `failed`. The section lays each case's attempts at its row in the case index and stores them compressed, so a record grows by about 1.3 bytes for each case its runner ran once; a section an earlier build laid by case id reads as not kept. A run whose attempts take more than the record keeps of its cases keeps none of them and says so on stderr.
