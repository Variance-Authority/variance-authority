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
