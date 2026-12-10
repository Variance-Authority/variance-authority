# Results: `variance proves` on public projects

Measured on 10 December 2026 by [the protocol](PROTOCOL.md), with the build of pull
request 2296 unless a line says otherwise. The raw figures are in `raw/`.

## 1. Speed

Median wall-clock seconds of three cold asks, and of three Stryker runs. Past the cap
counts the breaks an ask left untried, so an answer with any is not a full one.

| File | `proves` | Stryker | Past the cap |
|---|--:|--:|--:|
| query `infiniteQueryBehavior` | 14.0 | 12.2 | 0 |
| query `retryer` | 32.5 | 85.0 | 59, and 350 pairs not judged |
| query `utils` | 4.6 | 21.0 | 0 |
| query `mutationCache` | 3.3 | 6.4 | 0 |
| query `mutationObserver` | 4.1 | 8.1 | 0 |
| hono `request` | 1.3 | 3.4 | 0 |
| hono `jsx/base` | 4.3 | 7.0 | 35 |
| hono `define-handler` | 7.1 | 3.3 | 14 |
| hono `trailing-slash` | 3.2 | 3.6 | 0 |
| hono `accept` | 216.3 | 16.6 | 4 |
| umami `request` | 16.5 | 40.0 | 0 |
| umami `auth` | 6.0 | 56.7 | 0 |
| umami `LookupField` | 3.0 | 11.2 | 0 |
| umami `WebsiteValueComboBox` | 2.9 | 8.3 | 0 |
| umami `flags` | 2.0 | 3.6 | 0 |
| db `state` (two asks, one Stryker run) | 143.4, 136.5 | 117.2 | 318, 310 |

- 14 of 16 are under the bar of 60 s. `accept` and db `state` are not.
- `proves` is faster on 12 of 16. Eight of those are full answers: `retryer`, `jsx/base`,
  `trailing-slash` and umami `request` leave breaks or pairs unjudged.
- The three asks of a file stay within a tenth of their median, except
  `infiniteQueryBehavior` (12.8–15.5), `utils` (4.6–5.7) and umami `request` (15.7–21.6).
- 2213 asks for `infiniteQueryBehavior` under 30 s with the verdicts of the build before:
  14.0 s, and 83 of its 681 pairs changed. All 83 read hung before; 47 now read stopped,
  26 passed and 10 not reached. So the time is met and the same verdicts are not.
- 2227 asks for it and `retryer` under Stryker's: `infiniteQueryBehavior` is not.
- `utils`, `mutationCache` and `mutationObserver` keep every verdict of the build before
  2216: 2,051, 621 and 1,038 pairs of a break and a test, with pairs of the same name counted once.
- `retryer` lost verdicts in 2216, not in 2296: 601 pairs judged before it, 78 after it,
  107 with 2296. With pull request 2306 it judges 844 in 25.8 s, with none past the cap.
- Pairs are left not judged on other files too, with 2306 and without: hono
  `define-handler` 529, `jsx-base` 232, `trailing-slash` 72 and `accept` 31, db `state` 461,
  and umami `request` 124. Nobody has looked into why.
- 2306 keeps every verdict on 14 of the 16 files. On `retryer` six pairs move from hung to
  stopped, and on db one moves from stopped to passed, in a test that draws a random seed
  (`raw/fixed.jsonl`).
- `accept` spends 136 s on 339 finished attempts that are thrown away after a stall
  (2299), and an attempt takes about 460 ms where 40 ms would do (2300).

## 2. Truth

120 rows that read `proven`, 30 from each project. The interval is 95%.

| | Rows | Share |
|---|--:|--:|
| The chosen failure is a crash | 12 | 10% (6–17) |
| It is a failure in setup | 5 | 4% (2–9) |
| Either | 17 | 14% (9–22) |
| No proving test fails on an assertion | 10 | 8% (5–15) |

By project, crash or setup: query 5, hono 8, umami 3, db 1, each of 30. If the seven db
rows that check the property harness count as setup, 24 of 120 (20%, 14–28). A second
reader agreed on 28 of 30 rows; the two others are both harness tests. One row fails on a
query that finds no element, counted as an assertion.

## 3. Reach

A pair is one break and one test. Hung and not judged are not verdicts on a check.

| Runner, file | Ask | Pairs | Failed | Hung | Survived | Not reached | Not judged |
|---|--:|--:|--:|--:|--:|--:|--:|
| Jest, rhf `errorMessage` | 14.2 s | 142 | 28 | 104 | 10 | 0 | 0 |
| Jest, rhf `useFormState` | 10.3 s | 147 | 68 | 37 | 42 | 0 | 0 |
| Jest, rhf `getDirtyFields` | 7.1 s | 293 | 216 | 0 | 77 | 0 | 0 |
| Jest, social-app `feedback` | 4.7 s | 36 | 19 | 0 | 17 | 0 | 0 |
| Jest, social-app `useAtmosphereLike` | 12.3 s | 37 | 19 | 0 | 14 | 4 | 0 |
| Jest, social-app `analytics` | 13.5 s | 367 | 125 | 0 | 206 | 36 | 0 |
| Playwright, rhf `reset` | 72.7 s | 7 | 4 | 3 | 0 | 0 | 0 |
| Playwright, rhf `watchUseFieldArray` | 104.6 s | 27 | 10 | 6 | 11 | 0 | 0 |
| Playwright, rhf `customSchemaValidation` | 77.3 s | 12 | 12 | 0 | 0 | 0 | 0 |
| Playwright, lexical `ElementFormat` | 110.1 s | 20 | 0 | 0 | 0 | 0 | 20 |
| Playwright, lexical `TablesHTMLCopyAndPaste` | 112.6 s | 20 | 0 | 0 | 0 | 0 | 20 |
| Playwright, lexical `ListsCopyAndPaste` | 46.8 s | refused | | | | | |
| Rstest, six files of rslib and rspress | 3.2–5.8 s | 242 | 0 | 0 | 0 | 0 | 242 |

The counts, and the fine breaks each ask says it did not try, are in `raw/reach-rows.jsonl`.
None of these runners tries a fine break, so none of these rows can read `proven`.

Rows repeated by hand, the first two judged of each runner and project. This table is
their only record. Rstest and
lexical have none.

| Row | `proves` | By hand | Right? |
|---|---|---|---|
| rhf, Jest, `errorMessage.tsx` lines 58-60 skipped | 1 of 11 failed, 10 survived | 8 failed | no: a snapshot failure reads survived (2310) |
| the same, always taken | 11 hung | 14 failed, none hung | no: a run stopped at its deadline calls every test hung (2311) |
| social-app, `feedback.tsx` lines 40-42 skipped | 5 of 6 failed | 5 failed | yes |
| the same, always taken | 4 of 6 failed | 9 of 12 failed | for the six it asks; the other five that fail are not asked (2312) |
| rhf, Playwright, `reset.tsx` lines 4-49 returns nothing | hung | failed at Playwright's 30 s limit | the test does stall; the row is stopped before the limit |
| rhf, Playwright, `reset.tsx` lines 29-42 returns nothing | failed at `reset.spec.ts` line 22 | failed at `reset.spec.ts` line 22 | yes |

So the Jest counts above are what `proves` says, not what is true: the survived and hung
columns hold wrong rows.

Playwright with the project's own port and build folder gives no usable answer (2313),
and a run can leave its web server behind (2314). Rstest and a Vite 8 build are never
served the break (2307).

## 4. One function

The need is there. Stryker limited to one function is faster than the narrowest `proves`
ask on 9 of 13 functions, and on all three projects. Issue 2301 holds it. A function's
share of the rows its ask prints is 9.5% at the median, from under 1% to 46%.

Two functions take over a minute. hono's `getNextAcceptValue` takes 229 s. The second row
of query's `createRetryer/continue` came after 135 s, in the fourth ask, and 34 breaks of the
file were still untried after six. With pull request 2306 the whole `retryer` ask takes 25.8 s
and leaves none untried.

## Not measured

- Fine breaks outside Vitest, since there are none.
- Whether Jest's wrong rows are few or many: two rows of one project were checked by hand.
- Verdicts on db against the build before 2216, which broke nothing there.
- An idle machine. Another session was building; each timed raw row carries its load average, and
  `fixed.jsonl` does not.

## Breaks of whole regions

Of the 2443 rows of the 16 files in section 1, asked with the build of pull request 2306,
534 are breaks of a whole region that some test failed under, and 181 that only survived.
At least 55 of the 181 are contradicted by another row of the same answer. From this folder,
`node whole.mjs raw/whole.jsonl --list` counts them and names the 55; `whole-rows.mjs` made the rows.
The asks ran beside other work, so a row may read hung that would not on a quiet machine.
