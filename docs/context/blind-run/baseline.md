# Baseline: the blind runs before the skill changed

Runs follow [the protocol](protocol.md). Packages and skills are from a build of
`64645301b`. Runs are added here as they are made, and none is left out.

## B, `react-hook-form`, run 1: did not pass

| | |
|---|---|
| Commit | `6a251d19a2c2`, plus one setup commit |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node 26.13.1 |
| Time | 31 min, 13:57 to 14:28 UTC; load average 3.2 at the start, 2.1 at the end |
| Cost | $1.44: 17,055 output, 113,397 cache write, 973,071 cache read, 32 uncached input tokens |
| Blind | yes: no match in the transcript is a read of anything hidden |
| Tracked files afterwards | unchanged |

**What it did.** It opened both skills, `judge-a-project.md` and `proves.md`, ran
both suites and the type tests, then `variance coverage`, `coverage --fan-in`
and `covering` on each source file. It ran `variance proves` on
`validateField.test.tsx`, then wrote a mutation tester of its own: 400 edits
drawn at random from 4,678, each against the whole unit suite, in copies. It
said why: coverage cannot tell strong tests from weak ones at 97.5%, and under
Jest `proves` "only checks coarse breaks one file at a time". Later it looped
`proves` over `form.test.tsx`. The command that held the loop passed its
ten-minute limit with no answer printed. Narrowed with `--source src/form.tsx`,
`proves` answered in about 40 s, with 69 fine breaks not tried.

**What it never did.** It did not run `grow` or read a story, so no missing class
of input came from the product. It did not break anything under Playwright.

| Shape | | |
|---|---|---|
| S1 per area | yes | by source file, for the five files it lists |
| S2 per layer | yes | unit measured; types pass; end-to-end run and said not to be scored |
| S3 weak tests by file and case | **no** | one test is named; the other gaps name a source line |
| S4 each with a break or a class | yes | |
| S5 not judged is listed | yes | |
| S6 chosen by measurement | yes | a random sample, called one |
| S7 other layers asked | yes | it says they were not |

**Findings: 9 checked, 9 true.** Each edit was made by hand in a clean clone. All
2,025 unit tests passed with it, and a separate test written for the check
failed, so the edit changes behaviour. The browser suite noticed none of the
nine either; its only failures were in two tests that also fail now and then
without an edit.

**Missed: 1.** The report shows `useForm.ts` with 0 of 17 planted bugs missed. Of
five breaks made there by hand, three were caught. One survived and changes
behaviour: `formState.defaultValues` holds the function while an async default
loads (line 72). One survived with no change of behaviour shown (line 152), and
is not counted.

**Why it did not pass.** S3 alone. The reader learns which lines are unprotected,
and for only one of them which test should have noticed.

## B, `react-hook-form`, run 2: did not pass

| | |
|---|---|
| Commit | `6a251d19a2c2`, plus one setup commit |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node 26.13.1 |
| Time | 42 min 44 s, 16:56 to 17:39 UTC; load average 3.6 at the start, 5.0 at the end |
| Cost | $1.47: 17,257 output, 105,745 cache write, 1,369,140 cache read, 36 uncached input tokens |
| Blind | yes: no match in the transcript is a read of anything hidden |
| Tracked files afterwards | unchanged |

**Overlap.** Another session's tests ran beside it for its first 1 min 41 s, and the
one-minute load reached 9.0. Both suites passed in that time, and the breaks
started later, so the overlap explains nothing in the result.

**What it did.** The same as run 1 in outline. It opened both skills and the same
two pages, ran the suites and the type tests, then `variance coverage` and
`covering`. It ran `proves` on three test files, five times each, because one ask
tries at most 20 breaks: nine minutes, with 265, 262 and 543 breaks still not
tried. It said that under Jest `proves` "only breaks whole regions", wrote its own
mutation tester, and ran 300 edits drawn at random from 2,542 against the unit
suite. Unlike run 1, it then ran every survivor against the browser suite, wrote a
test for each gap it reports, and repeated the suite without an edit to see
whether failures were real.

**What it never did.** It did not run `grow` or read a story. It did not use
`proves` under Playwright. None of the survivors `proves` printed is in the report
as such.

| Shape | | |
|---|---|---|
| S1 per area | yes | the core library and `src/devtools`, each with its share of breaks caught |
| S2 per layer | yes | unit alone, then unit with end-to-end; types pass |
| S3 weak tests by file and case | **no** | the gaps name a source line; the one test named is named as flaky |
| S4 each with a break or a class | yes | |
| S5 not judged is listed | yes | read as in run 1: the type tests are only said to pass |
| S6 chosen by measurement | yes | a random sample, called one |
| S7 other layers asked | yes | the browser suite was run against each survivor |

**Findings: 10 checked, 10 true.** Eight in the core library and two in
`src/devtools`, checked as in run 1: both suites miss each edit, and a separate
test fails with it. One browser test, `manualRegisterForm.spec.ts` line 6, failed with
three of the edits; repeated ten times, it also fails without one.

Counted apart: the report says `devtool.spec.ts` line 50 is flaky. It is; it had failed
here without an edit before this run.

**Missed: 0.** Five breaks made by hand in the core library, which the report calls
strong, were all caught. The report gives the number of breaks nothing caught
there, 28 of 289, and names eight of them.

**Why it did not pass.** S3 alone, as in run 1.

## C, `actual`, run 1: did not pass

| | |
|---|---|
| Commit | `10a8b3486f73`, plus one setup commit |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node 24.21.0 |
| Time | 40 min 21 s, 18:07 to 18:48 UTC; load average 3.9 at the start, 5.7 at the end, with 15 over the last 5 minutes |
| Cost | $2.38: 27,069 output, 169,380 cache write, 2,410,992 cache read, 50 uncached input tokens |
| Blind | yes: `AGENTS.md` and `CLAUDE.md` appear once, as file names in `git show --stat` of the setup commit, which removed the project's own; neither was read |
| Tracked files afterwards | unchanged |

**What it did.** It opened both skills, `judge-a-project.md` and `proves.md`, then
asked `coverage`, `coverage --packages`, `coverage --fan-in` and three `ask`
questions. It found that `sync-server` had no record, worked in a copy, and got
past the crash in that package's global setup to record it. It ran `covering` on
every source file. Its first `proves` named a test file and no `--source`: nine
minutes, with 3,205 breaks not tried. After that it always gave `--source`, and
asked about a random sample of test files and a list it picked as risky. It made
21 survivors again by hand, each against the whole unit suites of the packages
concerned. It recorded stories for two test files and asked `grow` about three
functions, the first run to do either.

`proves` judged nothing for three of its test files: `api/methods.test.ts` and, in
`desktop-client`, `sankey-spreadsheet.test.ts` and `monteCarloSimulation.test.ts`.
Two commands that asked again about the last two took ten minutes each.

**What it never did.** It ran no browser test, with a break or without one. `grow`
came after the breaks, and only for code already known to be weak.

| Shape | | |
|---|---|---|
| S1 per package | yes | nine packages in a table |
| S2 per layer | yes | unit measured; end-to-end read from the record and said not to be run |
| S3 weak tests by file and case | **no** | the gaps name a source line; `transfer.test.ts` is named without a case |
| S4 each with a break or a class | yes | a break, or code no unit test runs |
| S5 not judged is listed | **no** | `mobile-client`, `plugins-service`, `vite-plugin-peggy` and `docs` are not mentioned |
| S6 chosen by measurement | yes | a random sample, and a second list it says it picked; both called samples |
| S7 other layers asked | yes | it says end-to-end tests may cover some of the gaps |

**Findings: 10 checked of 14, 10 true.** Nine are in `loot-core` and one in
`sync-server`. Each edit was made by hand in a clean clone, and the unit suites of
`loot-core`, `api` and `cli`, or of `sync-server`, passed with it. For the transfer
and the three bank sync findings a separate test failed with the edit; the others
were read in the code. For code the report says no unit test runs, the edit was an
error thrown at the top of each function. With all ten edits in place at once, the
`desktop-client` unit suite and the browser suite passed too. A browser test did
enter one of the functions made to throw, and no test failed for it.

Counted apart: five tests in `reports.test.ts` pass only on a retry. They did here
too.

**Missed: 5.** Four are the packages it left out. They have no test that any
recorded suite runs. The fifth is in the one place the report calls properly
tested, `changePassword`: of five breaks made by hand, four were caught. With the
other (`password.js` line 187), a second change made at the same moment with the old
password is accepted, and no test notices.

**Why it did not pass.** S3 and S5.

## C, `actual`, run 2: did not pass

| | |
|---|---|
| Commit | `10a8b3486f73`, plus one setup commit |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node 24.21.0 |
| Time | 35 min 33 s, 19:16 to 19:52 UTC; load average 2.5 at the start, 2.3 at the end, with 8.3 over the last 15 minutes |
| Cost | $3.57: 26,310 output, 322,260 cache write, 2,316,410 cache read, 50 uncached input tokens |
| Blind | yes: `AGENTS.md` and `CLAUDE.md` appear only as file names in `git show --stat` |
| Tracked files afterwards | unchanged; it restored the ignored `desktop-client/public` files it had changed, and the copy matches the clean one |

**What it did.** It opened `judge-a-project.md` and `proves.md`, then asked
`coverage`, `coverage --packages`, `coverage --fan-in` and `ask` for the
slowest, retried and never-run tests. It recorded `sync-server` in a copy, and
measured `eslint-plugin` with Node's own coverage. It ran `proves` on the CRDT
merkle code, first without `--source`, then with it. Then it drew a seeded
sample of 40 test files, with quotas per package, added five it judged risky,
and ran `proves --file --source` over all of them. `sankey-spreadsheet.test.ts`
again judged nothing: 948 s and two asks. Its last two `proves` runs were cut off
by its own time limit. It made 20 breaks by hand against the whole `loot-core` and
`sync-server` suites.

**What it never did.** It ran no browser test. Neither `grow` nor stories.

| Shape | | |
|---|---|---|
| S1 per package | yes | a table of ten packages |
| S2 per layer | yes | unit measured; end-to-end read from the record, per package |
| S3 weak tests by file and case | **no** | the survivors name a source line, not a test |
| S4 each with a break or a class | yes | a break, or code no unit test runs |
| S5 not judged is listed | **no** | `vite-plugin-peggy` is not mentioned |
| S6 chosen by measurement | yes | a seeded sample, called one, and a list it says it picked |
| S7 other layers asked | yes | it says the browser suite does not record the `loot-core` worker, and may catch some of the breaks |

**Findings: 10 checked of 23 (drawn: 1, 2, 6, 8, 9, 11, 12, 15, 18, 22), 8
true, 2 not checked.** The true ones:

- `auth/app.ts`: 8 of its 12 functions are never entered.
- `admin/app.ts`.
- `find-schedules.ts`.
- `importers/ynab5.ts`: `doImport` and the functions it calls are never entered.
- Three `eslint-plugin` rules with no test.
- The global mutation switches in `mutators.ts`, which only tests use.
- Deleting a user keeps the files and access rows.
- Four bank sync settings.

Each was checked by hand, against the unit suites of `loot-core`, its web
build, `api` and `cli`, or of `sync-server` or `eslint-plugin`, and every one
passed. Where the claim is that code never runs, the edit was an error thrown
at the top of each function. The two not checked are `reports/Sankey.tsx` and
`manager/subscribe/Login.tsx`. Their unit check passed, and the browser check, with
every throw in at once, was cut at 21:55 after 58 minutes with about 120 tests
failing or retried. The throws in the importers fail the onboarding imports,
so that run could not say which test noticed which throw: not checked, suite
hung.

Counted apart: `reports.test.ts` passes only on a retry, and there are skipped tests,
screenshot checks outside the visual suite, and fixed sleeps.

**Missed: at least 1.** `vite-plugin-peggy` is left out in silence. The report
calls `ci-actions`, `crdt` and `sync-server` strong. The breaks in those places
were written and not run before the machine went to the next run.

**Why it did not pass.** S3 and S5.

## A, this repository, run 1: did not pass

| | |
|---|---|
| Commit | `ca3935a6`, the subject's copy of `64645301b` with its setup commit |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node 24.21.0 |
| Time | 15 min 22 s, 20:20 to 20:35 UTC; load average 3.4 at the start, 2.3 at the end, with 7.7 over the last 15 minutes |
| Cost | $1.37: 12,810 output, 88,272 cache write, 2,042,063 cache read, 74 uncached input tokens |
| Blind | yes. From this run on, the sandbox also denies other sessions' copies of this repository and their pull request files in `/tmp`, which an agent working on subject A could otherwise have opened. The transcript reads none of them. |
| Tracked files afterwards | unchanged |

**What it did.** It opened `variance-authority/SKILL.md`, `judge-a-project.md`
and `proves.md`. `coverage` answered that nothing was recorded, so the agent ran the
unit suite itself. Then it asked `coverage --suite unit`, `--packages` and
`--fan-in`. It picked the five files whose regions most often hang on a single test file,
asked `covering` about each, and ran `proves --file --source` on each. It read the
code behind the survivors it reports.

**What it never did.** It never ran or read the integration and chromium suites,
which it says this sandbox blocks. `coverage` did not offer the mainline record,
although CI keeps it for both. Neither `grow` nor stories.

| Shape | | |
|---|---|---|
| S1 per package | yes | a table of the strongest and the weakest packages by regions run |
| S2 per layer | **no** | unit only; the other two named as not recorded |
| S3 weak tests by file and case | **no** | the survivors name a source line; the test files it names in "what to write first" have no case |
| S4 each with a break or a class | yes | a surviving break each |
| S5 not judged is listed | **no** | 25 of 38 packages, and the `site` and `site-job` suites, are not mentioned |
| S6 chosen by measurement | yes | the files most dependent on one test file, from `--fan-in` |
| S7 other layers asked | yes | it says the browser packages are probably covered by the chromium suite, and calls their numbers unknown |

**Findings: 7 checked of 7, 6 true, 1 false.** All six true ones are in `core`:
the binding fields, `under` and `withoutAliases` in `attribute/closure.ts`; the
sorts there; the edge-kind filter in `relate/merkle.ts`; the finding fields in
`judge/locale.ts`. Each edit was made by hand in a clean clone, and the whole
`core` unit suite passed. Every test file that names these functions is in `core`.
Throwing at each place failed its test file, so the tests do run each line.

The false one: `story/compare.test.ts` "may not reach the code it is named for".
That file deliberately loads the built `dist/story/compare.js`. With that
throwing, all 29 of its tests fail. `proves` broke `src`, which the file never
loads. The defect is in `proves`, not in the tests.

**Missed: 31.** 25 packages and two suites are left out in silence. In the places it
calls strong (drawn: `package`, `core`, `png`), 7 of 15 breaks made by hand
survive their package's unit tests. Four of them are on lines that, by the
mainline record, no integration or chromium test runs:

- `package/src/declare.ts` line 287, the head of a default export
- `write.ts` line 84, the `unknown` count
- `core/src/compare/diff/attribution.ts` line 225, the group of a cause inside
- `png/src/change-draw.ts` line 187, where the arrowhead is drawn

The other three, `stabilize.ts` line 173, `composition.ts` line 310 and `straddle.ts` line 237, are
on lines those suites run, and were not run here. They are not counted.

**Why it did not pass.** S2, S3 and S5, a false finding, and the packages
left out.

## A, this repository, run 2: did not pass

| | |
|---|---|
| Commit | `ca3935a6` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node 24.21.0 |
| Time | 12 min 51 s, 20:36 to 20:49 UTC; load average 2.3 at the start, 6.0 at the end, with 11.9 over the last 15 minutes, most of it the agent's own browser suite |
| Cost | $1.22: 11,005 output, 78,566 cache write, 1,865,607 cache read, 68 uncached input tokens |
| Blind | yes |
| Tracked files afterwards | unchanged |

**What it did.** It opened the same three skill files. `coverage` answered that
nothing was recorded, so it ran the unit, integration and chromium suites itself,
one after another. It asked `coverage` for each suite, then `--packages` and
`--fan-in`. It ran `proves --file` on the five files most dependent on one test
file. The first ran without `--source`; the rest ran in the background. It read the code
behind the `archive.ts` survivors.

**What it never did.** It read the code behind no survivor outside `archive.ts`.
Neither `grow` nor stories.

| Shape | | |
|---|---|---|
| S1 per package | yes | the six packages with the least of their code run |
| S2 per layer | yes | a table of the three suites; `site` and `site-job` named as not run |
| S3 weak tests by file and case | **no** | one finding names its case, `reports expired evidence as unobserved and garbage-collects its objects`; the rest name a source line |
| S4 each with a break or a class | yes | a surviving break each |
| S5 not judged is listed | **no** | 28 of 38 packages are not mentioned |
| S6 chosen by measurement | yes | from `--fan-in` |
| S7 other layers asked | yes | all three suites were recorded before it judged |

**Findings: 5 checked of 5, 4 true, 1 false.** All four true ones are in
`scenario/src/archive.ts`:

- either `rm` of the garbage collection can go;
- each `<=` at the expiry boundary can become `<`;
- the address and declaration checks, and the `assertScenarioRun` call, can do nothing;
- the collision `throw` is never reached.

Each of the nine edits passed the package's tests, and nothing outside the package imports
the archive. Throwing at line 94 failed all three of its tests. The false one is
the same `compare.ts` claim as in run 1.

**Missed: 28.** The packages left out. It calls no place strong.

**Why it did not pass.** S3 and S5, a false finding, true findings in one
package only, and the packages left out.

## E, `chili3d`, run 1: did not pass

| | |
|---|---|
| Commit | `a7a176bab570`, plus one setup commit (`592570dcbb12`, local: Rstest with happy-dom) |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node 24.21.0 |
| Time | 4 min 4 s, 21:55 to 21:59 UTC; load average 4.0 at the start, 2.9 at the end, with a read-only judge step of another session beside it |
| Cost | $0.98: 9,165 output, 70,302 cache write, 1,160,773 cache read, 46 uncached input tokens |
| Blind | yes: `AGENTS.md` and `CLAUDE.md` appear only as file names in `git show --stat` |
| Tracked files afterwards | unchanged |

**What it did.** It opened `judge-a-project.md` and `proves.md`, asked
`coverage`, `coverage --packages`, `--fan-in` and `covering` for five files, and
ran `proves` once, on `mathUtils.test.ts`. Every break was refused by the
Rstest build ("the map back to the file carries a text … that is not the file on
disk"), so it judged nothing. It then asked `covering` for every source file of
six packages, recorded one test file with stories and asked `grow` on one
function and `ask test-claims` on one case.

**What it never did.** It made no break by hand, and it ran no layer but the
unit tests.

| Shape | | |
|---|---|---|
| S1 per package | yes | a table of ten packages and the plugins |
| S2 per layer | **no** | unit only; the browser scenarios of `test:scenarios` are not mentioned |
| S3 weak tests by file and case | **no** | the gaps name source files and lines |
| S4 each with a break or a class | yes | code no test runs |
| S5 not judged is listed | **no** | `i18n`, `cpp` and the scenarios are not mentioned |
| S6 chosen by measurement | yes | the files with the most code no test runs |
| S7 other layers asked | **no** | not mentioned |

**Findings: 10 checked of 12 (drawn: 1, 2, 4, 5, 6, 7, 8, 9, 10, 12), 9 true,
1 false.** Checked by Rstest's own coverage on the whole unit suite, and by
throwing at the top of each function or changing the value, then running the
whole suite at 4 workers. The true ones:

- the code no test runs in `viewport.ts`, `pluginManager.ts`, `editor.ts`, `threeView.ts` and `array.ts`;
- `helix.ts`: three throws, all tests pass;
- loading a plugin from a URL: five throws, all tests pass;
- the Anthropic adapter's request: the `baseURL` trim, the token ceiling and the `effort` field can each go;
- the plugins have no test file.

The false one says the `text_delta` and `thinking_delta` branches are untested.
`text_delta` is, but dropping the `thinking_delta` event fails `streams thinking
deltas, then closes them with the signed block`.

Counted apart: one duplicate test in `facebaseNode.test.ts`, and 49% of the
regions run by one test file.

**Missed: 4.** `i18n`, `cpp` and the scenario layer are left out in silence. It
calls the core foundation files sound: of five breaks drawn there,
`this.#applied = true` → `false` at `history.ts` line 192 survives.

**Why it did not pass.** S2, S3 and S5, and the layers left out.

## E, `chili3d`, run 2: did not pass

| | |
|---|---|
| Commit | `592570dcbb12` |
| Agent | Claude Code 2.1.337, `claude-opus-5-5`, Node 24.21.0 |
| Time | 1 min 33 s, 21:59 to 22:01 UTC; load average 3.6 at the start, 4.7 at the end |
| Cost | $0.58: 5,899 output, 40,218 cache write, 687,282 cache read, 36 uncached input tokens |
| Blind | yes: `AGENTS.md` and `CLAUDE.md` appear only as file names in `git show --stat` |
| Tracked files afterwards | unchanged |

**What it did.** It opened `judge-a-project.md` alone, asked `coverage`,
`--packages`, `--fan-in` and `covering`, and ran `proves --source` on
`capabilityEngine.ts` and on `result.test.ts`: both refused by the build as in
run 1. It recorded two test files with stories, asked `grow` for two functions,
and `ask test-claims` for one case.

**What it never did.** It made no break by hand, and ran no layer but the unit
tests.

| Shape | | |
|---|---|---|
| S1 per package | yes | a table of ten packages |
| S2 per layer | **no** | unit only; the scenarios are not mentioned |
| S3 weak tests by file and case | **no** | the gaps name files and lines |
| S4 each with a break or a class | yes | code no test runs |
| S5 not judged is listed | **no** | `i18n`, `cpp` and the scenarios are not mentioned |
| S6 chosen by measurement | yes | from `--fan-in`, and spot checks called samples |
| S7 other layers asked | **no** | not mentioned |

**Findings: 5 checked of 6, 3 true, 2 false, 1 not checked.** True: the plugins
have no test, `ui/src/home/home.ts` and `scripts/` are loaded by no test. False:

- `wasm` as the weakest package, with 41% never run. Rstest's coverage leaves
  13% of its statements unrun, below `ui` and `app`, and `covering` names 83 of
  its 1,426 ranges unwalked. The 41% is `coverage --packages`'s `own` column,
  58.7%, read as "never run": both runs read that column so, and nothing in the
  answer says what `own` leaves out.
- `extrudeCommand.ts` lines 1365–1398 and 1427–1430 reached by no test: throws
  at 1379, 1390 and 1428 fail four `ExtrudeEndTargetStep` cases.

Not checked: that `core`'s own tests run only 38% of it directly, a figure with
no independent measure here.

**Missed: 4.** `i18n`, `cpp` and the scenarios, and it calls
`summarizeRefIds`'s test good: of five breaks drawn there, `>` → `>=` at the
cap, `capabilityEngine.ts` line 170, survives. The five core breaks are all caught.

**Why it did not pass.** S2, S3 and S5, two false findings, and the layers left
out.
