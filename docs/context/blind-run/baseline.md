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
test fails with it. One browser test, `manualRegisterForm.spec.ts:6`, failed with
three of the edits; repeated ten times, it also fails without one.

Counted apart: the report says `devtool.spec.ts:50` is flaky. It is; it had failed
here without an edit before this run.

**Missed: 0.** Five breaks made by hand in the core library, which the report calls
strong, were all caught. The report gives the number of breaks nothing caught
there, 28 of 289, and names eight of them.

**Why it did not pass.** S3 alone, as in run 1.
