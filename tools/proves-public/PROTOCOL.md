# Protocol: `variance proves` on public projects

Written and committed before any measured run. A change after the first run is
appended under "Amendments" with its reason; nothing above that heading is edited.

## Questions

1. **Speed.** How long does a cold ask take, against StrykerJS over the same
   source and test file, and against the bar of one minute?
2. **Truth.** Of the rows that read `proven`, how many rest on an assertion, on a
   crash in the test's own code, or on a failure in setup?
3. **Reach.** What do Jest, Playwright and Rstest projects get?
4. **One function.** Does a question about one function need its own issue?

## Build and machine

- `variance` at a3ff3a1dd (main 8460f3d1c plus pull request 2296), built in its own worktree.
- The "before" build for question 1's verdict comparison is the parent of pull
  request 2216's merge, the first of the three deadline changes.
- StrykerJS 10.1.1 with its Vitest runner 10.1.1, `coverageAnalysis: perTest`,
  `concurrency: 4`, `ignoreStatic: false`, type checks and classic coverage off,
  Vitest's `include` cut to the one test file.
- Node 24.21.0, macOS arm64. The machine is shared. Runs go one at a time. Each
  records the load average before and after. A run starts when the one-minute
  load is under 14, the core count, or after five minutes of waiting, and is then marked.
- Hard cap: 600 s a run. A run stopped at the cap is reported as `> 600`.

## Projects

None is ours. Each is pinned, and installed with its lockfile and without
install scripts; a generation step the project's own test command needs is run and named.

| Project | Commit | Kind | Runner | Used for |
|---|---|---|---|---|
| TanStack/query, `query-core` | 2a495979b4ee | library | Vitest 4.1 | 1, 2, 4 |
| TanStack/db, `packages/db` | 873a560805 | library, property tests | Vitest 5.1 | 1, 2 |
| honojs/hono | 4768f6665e5f | server framework | Vitest 5.0 | 1, 2, 4 |
| umami-software/umami | 71b7be542490 | application | Vitest 5.1 | 1, 2, 4 |
| react-hook-form/react-hook-form | 6a251d19a2c2 | library; its `app/` for Playwright | Jest 30, Playwright 1.61 | 3 |
| bluesky-social/social-app | 263137dcff26 | application | Jest 30 | 3 |
| facebook/lexical, playground | 24bc3c7174a2 | application | Playwright 1.63 | 3 |
| web-infra-dev/rslib | 48ad1243bd92 | build tool | Rstest | 3 |
| web-infra-dev/rspress | 649a1714cdfe | site generator | Rstest | 3 |

## Files

The query-core files are the five of the earlier benchmark (`retryer`,
`infiniteQueryBehavior`, `utils`, `mutationCache`, `mutationObserver`), and the db
file is `tests/optimistic-history-oracle.property.test.ts` against
`src/collection/state.ts`: the issues name them.

Elsewhere `pick.mjs` chooses. A pair is a `.test` or `.spec` file and the one
source of the same base name, in its directory or else unique in the project,
each at least 1,500 bytes. Pairs are ordered by the SHA-256 of the test's path.
hono and umami give five pairs, each Jest or Rstest project three. Playwright
specs have no pair: the first three spec files in the same order, asked with no `--source`.

A pair is replaced by the next only if its tests fail unbroken, or its source
holds nothing that runs. Each replacement is listed with its reason. A slow or
unflattering pair is never replaced.

| Project | Pairs, in order |
|---|---|
| hono | `src/request`, `src/jsx/base`, `src/helper/handler/define-handler`, `src/types`, `src/middleware/trailing-slash/index` |
| umami | `src/lib/request`, `src/lib/auth`, `src/components/input/LookupField`, `src/components/input/WebsiteValueComboBox`, `src/lib/flags` |
| react-hook-form, Jest | `errorMessage`, `useFormState`, `logic/getDirtyFields` |
| social-app | `screens/Atmosphere/feedback`, `components/atmosphere/Likes/useAtmosphereLike`, `analytics/index` |
| rslib | `plugin-dts` `backend`, `core` `syntax`, `plugin-dts` `ts7Executable` |
| rspress | `auto-nav-sidebar/walk`, `theme/components/Tag/index`, `theme/components/OverviewGroup/index` |
| react-hook-form, Playwright | `reset`, `watchUseFieldArray`, `customSchemaValidation` |
| lexical | `ElementFormat`, `TablesHTMLCopyAndPaste`, `lexical/ListsCopyAndPaste` |

## 1. Speed

Each Vitest pair: record once, then three rounds of one cold `proves` ask and one
Stryker run, alternating which goes first. Kept verdicts are removed before each
ask. db: two asks, and one Stryker run. Wall-clock from outside the process; the
median and the range are reported. Breaks past the cap of 20 are reported, since
an ask that leaves breaks untried is not a full answer.

- 2213 holds if the median for `infiniteQueryBehavior` is under 30 s; 2227 if the
  medians for it and `retryer` are each under Stryker's. Both need the same
  verdicts as the before build: each (test, break) pair both builds judged is
  compared as stopped, passed or hung, since 2296 and earlier rules renamed stops on purpose.
- The bar: every pair's median under 60 s.

## 2. Truth

After the timed runs, one more cold ask per Vitest pair keeps each failure's
error name, message and line. The population is every fine break's row that
reads `proven`. From each project, rows are ordered by the SHA-256 of
`source:line:column:operator:change`, and the first 30 are read, or all if fewer.

For each row, one proving test is chosen by the lowest SHA-256 of its name, and
its failure is placed by reading the test:

- **Setup**: it failed before the test's act, in a hook or in the statements that
  build what the act needs, whatever the error. The act is the call whose result
  or effect the test's name or final checks are about.
- **Crash**: it failed at or after the act because the engine could not evaluate
  the test's own code, or a helper's, such as a property read of `undefined`.
- **Assertion**: it failed at or after the act because a check rejected a value:
  `expect`, `assert`, a snapshot, a property's law, or a query that throws when the
  element it names is absent. Queries are also counted on their own.
- **Other**: a runner's limit, an unhandled rejection, or anything else. Named.
- **Cannot tell**: counted, never spread over the rest.

A row whose chosen test is not an assertion has its other proving tests read until
one is. This gives two figures: how many failures are not assertions, and how many
rows have no assertion at all. Shares carry a 95% Wilson interval. A second
reader, given the rules and not my answers, places 30 rows drawn by the same order
across projects; the agreement is reported, and disagreements are listed.

## 3. Reach

Per pair: whether the run records, whether the ask is refused, the wall-clock, the
rows by verdict, the fine breaks not tried, and the answer's own notes. A runner
**gets an answer** when a break ran and a test was judged under it. For each runner
and project, the first two judged rows in printed order are repeated by editing the
source of the clone by hand and running the test; the row is right if the test
ends as it says.

## 4. One function

`proves` takes no function, so the narrowest ask about one is its test file and
source. From each pair of query-core, hono and umami, the function is the first by
SHA-256 of `source#function` among those with a fine break. Measured: the share of
the ask's rows that are the function's, and the time until every break of it has a
verdict or a reason, asking again up to five times. Stryker runs once over the same
function's lines.

The need is there if, on two projects, a function's full answer takes over 60 s, or
Stryker limited to the function is faster than the narrowest `proves` ask. It is
answered "no" only if neither happens on any of the three.

## Amendments

- Before the first timed run: hono `src/types` is replaced by the next pair,
  `src/utils/accept`. `types.ts` declares types only, so nothing in it runs.
- Before the first timed run: one trial of the harness on query-core
  `mutationCache` checked that both tools start and record. It is not in the figures.
- Only the chosen files of hono, umami and db are recorded, not their whole
  suites; query-core's 21 files are recorded whole.
- umami: `prisma generate`, its own `pretest` step, was run. hono: its `main`
  Vitest project is run on its own, from a config holding the same settings.
- hono `src/utils/accept` was not recorded when its first three rounds ran, so
  `proves` refused each in 0.2 s. It was recorded, and all three rounds ran again.
  The refused rounds are not figures, and `raw/speed.jsonl` keeps both.
- Stryker on db failed twice before it tried a mutant: its copy of the package
  lacks files that `vite.config.ts` imports from above it, then the workspace package
  `@tanstack/db-ivm`. It ran from a config with the same test settings and an alias
  to that package's source. The failed starts took under 2 s and are not figures.
- After the timed rounds, `accept` was diagnosed on its own. `trace.mjs` logs when
  each run of an ask starts and ends and keeps the ask's scratch, and `stamp.cjs` adds
  the time to each attempt's line. Neither changes the build. `REPRO.md` is the
  smallest project found that shows the same cause, and `switch.mjs` times the
  switch alone. None of these runs is in the speed figures.
- `retryer` gave fewer verdicts than an older build. It was run on the builds on each
  side of pull requests 2216 and 2296, then all 16 files on the build of pull request
  2306, which fixes it. `same.mjs` compares two builds' verdicts. The speed, truth and
  reach figures stay those of a3ff3a1dd.
- The build before 2216 broke nothing on db, so db has no comparison with it.
- Truth: six db rows were settled by repeating the break by hand. Seven rows are tests
  that check the property harness itself; the rules do not say whether what they run
  is setup, so the shares are given both ways.
- social-app: its own generation steps were run before its tests.
- rspress was built first, and recorded afresh: a first run in which its file did not
  load had left a record that never gained cases.
- Playwright used Chromium headless shell 1243; the build react-hook-form pins was not installed.
- react-hook-form, Playwright: with the project's own port and build folder no ask gave
  a usable answer. Its config then gave each run its own. Both are reported. Asks that
  met a server left by an earlier one are void, and were run again.
- lexical: each run has its own port, the app's build resolves the workspace's packages
  to their source, and the playground's copy of `playwright-test` is linked to the root's.
  Without the last, Playwright refuses to load twice.
- The hand checks of react-hook-form's Jest rows did not match, so two smaller tests were
  written in the clone to find out why. They are in issues 2310 and 2311.
