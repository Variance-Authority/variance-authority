---
"@variance-authority/sense": minor
"@variance-authority/cli": minor
---

`variance proves` no longer counts a test that fails under the break of a whole region as proof. A row that says `returns nothing`, `skipped` or `always taken` now counts the tests that failed, as `1/1 failed: 1 at test/admit.test.ts:11`, whichever line they stopped at. Such a test needs the region to run, and may check nothing the region works out. Only a fine break, which changes one condition, operator, value, call or property, reads `proven` or `noticed by code`. A test that passes with a whole region broken is still named as `survived`.

Only Vitest tries fine breaks, so no row reads `proven` under Jest, Rstest or Playwright. The run end a policy's `verdict` reads gains `fine`, whether the break was a fine one: without it, no stop is `proven`. Verdicts kept from an earlier ask are read as none, so the next ask runs its breaks again.
