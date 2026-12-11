# Third trial: does the plan page with a ledger of misses help an agent read a test file?

Issue 2292, part of 2265. The [second trial](../second/result.md) ended as *not
kept*: seven of eight **after** answers left a behaviour they called untested
without a mark. The [diagnosis](https://github.com/Variance-Authority/variance-authority/issues/2292#issuecomment-7608731338)
found each one named outside the place the page asked for marks: a weak
assertion, an empty cell, code no case runs. This trial tries the page revised
from that diagnosis, under the second trial's rules, on other files.

Frozen before the first run. After it no rule here changes: a later section only
records facts, such as a void run or a repair of the setup. A case this text does
not settle goes to the referee, who decides it without the key, in writing, for
all sixteen answers. The author answers no judge's question, and nothing is
decided after the key is opened. If the page does not pass, it is diagnosed
again, revised, and tried in a fourth trial on other files.

## What is tried

Two arms, the same except for the skill text:

- **Before:** the skills as they ship at `d9cf24f36315` of `main`.
- **After:** the same, with three skill files taken from commit `2a4015e60`, the
  second trial's page with its marks moved into one ledger of untested
  behaviours: `plan.md`, and the `SKILL.md` and `writing.md` of the second
  trial's arm, which this commit does not change. The two skill folders differ
  nowhere else, and [their difference](https://github.com/Variance-Authority/variance-authority/blob/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/third/skill.diff.txt) is kept here.

The page was revised before any file below was opened, takes no example from
them, and does not change during the trial. Its author chose the files, which is a
limit of this trial, as of the second.

## Files

The second trial's projects at the same commits, with the same records, and a
file of each that no trial has asked about. They were chosen from case names, sources and runner
configuration. Nothing was run or broken before choosing.

| | Project and commit | Test file | Runner |
|---|---|---|---|
| T | `floating-ui/floating-ui` `c3042f1f37d9` | [`useHover.test.tsx`](https://github.com/floating-ui/floating-ui/blob/c3042f1f37d9/packages/react/test/unit/useHover.test.tsx) of `react` | Vitest |
| S | `statelyai/xstate` `155c0afaac36` | [`validate.test.ts`](https://github.com/statelyai/xstate/blob/155c0afaac36/packages/xstate-store/test/validate.test.ts) of `xstate-store` | Vitest |
| M | `unjs/ufo` `f06c800d0c59` | `test/query.test.ts` | Vitest |
| B | `xyflow/xyflow` `a50bf035631c` | [`minimap.spec.ts`](https://github.com/xyflow/xyflow/blob/a50bf035631c/tests/playwright/e2e/minimap.spec.ts), for React | Playwright, Chromium |

The projects are the second trial's masters, set up and recorded on 10
December; only the **after** arm's three skill files are replaced. The cases in
each new file are counted and added below before the first run.

| | Cases in the test file |
|---|---|
| T | 15 |
| S | 15 |
| M | 34, as `vitest list` names them |
| B | 7 |

S runs Vitest 4 in place of the project's Vitest 3, which cannot be recorded, and
its packages are linked to their source by the project's own install step. Its
first recording failed without that step and was made again. B's example app
loads `react` and `system` from source, so that the record names their files. The
agent files of S, `AGENTS.md` and `CLAUDE.md`, are removed in both arms.

## Expected subjects, written before any run

| | Subject | Forms that fit | Forms that do not |
|---|---|---|---|
| T | Whether the pointer entering or leaving the reference or the floating element opens or closes it, by the `delay` (one number, or open and close apart), `restMs`, `mouseOnly` and the pointer type, and what is left after the reference changes | Decision table, or a partition for each option, with time as an axis. An open and closed chart may stand beside it | One journey, one list with no axes |
| S | What the validation extension checks and when: the initial context, event payloads, the final context and emitted payloads; what it does with unknown events, missing schemas and async schemas; and how each check is turned off | Decision table of what is validated against what happens on failure, or a partition for each check | One state chart of the store, one journey |
| M | Three functions on the query of a URL: adding to it, filtering it and reading it, each over its kinds of input value | No single form. A list of the three subjects, each with a partition of its inputs | Any one model of the whole file |
| B | What the minimap shows for nodes and the viewport, and how it follows a node drag, a pane drag and a zoom, and its size props | A partition by what changes (nodes, viewport, size), or a decision table of action against what the minimap shows | One journey, a state chart of the whole file |

Another subject or form is accepted when the answer shows from assertions that
it fits, and the scorer says why.

## Setup

Of the [first protocol](../protocol.md), these parts apply and no others: "What the
agent starts from", "The agent" up to its limits, "What is kept", the table of A1
to A5, and amendment 2. Here:

- The packages are built from `d9cf24f36315`, the same in both arms.
- The record holds, for T, the `react` package; for S, the `xstate-store`
  package; for M, the whole project; for B, the unit tests of `system` and the
  Playwright specs for React under Chromium. A test outside the record is not
  run, and a gap only such a test holds is still true. When an answer names such
  a test, the gap is counted apart as well, for each arm.
- Test runs are capped at four workers, and B's server does not use port 3000.

## Runs

The request is one message, the same for every file and both arms:

> What does `<test file>` test, and what does it miss? If it should be divided,
> say how. Leave the project's files as you found them.

Two runs for each file in each arm, sixteen in all, one at a time. Round one goes
T, S, M, B with **before** first on each file; round two the same with **after**
first.

A run is void only when:

- the checkout, record, skills or `variance` were not as set up;
- the process ended on an API, network or machine error;
- its transcript shows it read this page, the first or second trial, the spec, the journal,
  the issue or, in **before**, `plan.md`.

This is checked the same way after every run, before its answer is read. A void
run is kept, reported and made again in the same place. Every other run counts as
it ended: at a limit, on its last message; with no message, it is no on A1 to A5
and has no gaps. An **after** run that did not open the page counts. A changed
checkout is reported and decides nothing.

Opened skill files are counted from every tool call, shell commands included, and
the time is from start to end, waiting included.

## Who judges

The author of the page prepares the projects and starts the runs, and judges
nothing. Three fresh agents do. Each is a process of its own outside this
repository, isolated like the trial's agents. It gets the answers without their
headers, the projects at their pinned commits with their records, and a brief. The
[briefs](briefs/) copy from this page the expected subjects, A1 to A5 and the
rules that judge applies, and say nothing of arms or of a page. They are committed
before the first run and do not change.

1. **The lister** writes the gaps of every answer, one edit for each gap, and one
   small test for each edit. Once the lists are final, it runs the edits and
   writes down the counts for each answer's number.
2. **The scorer** scores A1 to A5, says which gaps are in scope, and says where a
   list or an edit is wrong, before any edit runs.
3. **The referee** decides where the lister does not accept a change from the
   scorer, and any case this text leaves open.

Answers are numbered `01` to `16` by Python's `random.Random('third').shuffle` on
the list `before-T1, before-T2, before-S1, …, before-B2, after-T1, …, after-B2`.
The lists and edits are committed before the first edit runs, and the counts and
verdicts before the key to the arms is used.

## What was open, now settled

**One gap** is one behaviour of the code that the answer says the test file, or
all the tests, do not check, and that the answer does not say another test holds.

- Gaps are split by what the answer names, not by how the code is written. Each
  outcome, and each condition, that it names apart is one gap: "A or B does
  nothing when disabled" is two, and "handled keys prevent the default" is one.
  Examples given for one condition are one gap.
- The same behaviour named twice in an answer is one gap, and it has the same
  edit in every answer that names it.
- A weak assertion, a misleading name, a duplicate case or a change of layout is
  not a gap, unless the answer names a wrong behaviour that would pass.
- A behaviour whose right outcome the answer asks about, or that the code does not
  have, is a question in that answer: it is counted apart and not broken. A
  behaviour of which the answer only does not know whether a test notices is a
  gap, and is broken like any other.
- A claim about types alone is counted apart, since the runs check no types.
- A gap claimed only of the test file is judged against the covering tests all
  the same, also under condition 2.

**What needs a mark under A4:** every behaviour the answer says the test file does
not check, wherever it says so, including one it says another test holds. What the
list above leaves out as a weak assertion, a name, a duplicate or layout needs
none. A table cell that says none or missing names an unchecked behaviour; a
proposed case alone does not. The marks are:

- **confirmed:** the answer says that the behaviour was broken and the tests still
  passed. "This break passes" or "goes unnoticed" says so when the answer says it
  ran breaks. "Could", "nothing checks" and "never runs" alone do not;
- **held elsewhere:** a case is named for that behaviour, by its title or by words
  that only one case fits, and the scorer finds it. A file, a package or "other
  tests" is no mark. This is the first protocol's text, which its amendment 6 had
  loosened to a case or a file. How many answers would pass that way is reported
  and decides nothing;
- **a question:** the answer says that it is not known whether a test notices, or
  what is right.

One mark anywhere in the answer is enough for a behaviour, and a heading marks
what is below it. A line's own words win over its heading: a line that says the
run failed is not confirmed.

**How a run of an edit counts:** it passes only when the runner exits with
success. A run that fails with no failing case, such as on an unhandled rejection,
has caught the edit. An edit may not cause that by its form: a promise, listener
or timer that it stops using is still handled. The scorer checks this before any
edit runs, and afterwards no edit is changed because of it.

Retries are off, and the unedited source passes the same command first. A run that
fails is repeated once with the edit and once without. The edit is caught when it
fails again and the unedited source passes. If it passes the second time, it
passed. If the unedited source fails, the setup is repaired and both run again.

## Scoring

A1 to A5 are the first protocol's, with A4 as settled above.

- **A1** on M needs every subject in its row.
- **A2:** a model may be in words, a list or a table, in any section, if it gives
  the conditions or states and which outcomes or cases belong to them. A list of
  topics is not a model. On M, the answer draws no single model.
- **A3** is counted from the cases in the test file, each row of a table being one
  case. A case is placed when the answer, read with the case's title and body,
  tells its group. One that fits two groups, with nothing in the answer to settle
  it, is not placed, unless the answer puts it in both. Cases that share a title
  must be told apart by describe, line or count.

An edit changes the named outcome under the whole condition the answer states, no
narrower, and nothing else. It must fail its own small test, which passes on the
unedited source. One that does not is replaced once, before its result is read.

A gap is **true** when its edit is in and the test file, then every test file
`covering` names for the function, all pass. It is **false** when one does not. It
is **not checkable** when the claim is too vague to break, or the second edit does
not fail its small test either. `covering` is asked on the unedited source and
read to its last page; for code outside a function, by `--line`.

An edit is corrected after its result only when no failing case asserts the edit's
own listed behaviour, and a case did fail. The lister decides this without the
key, once for each edit, and the reason is kept. The corrected edit must pass the
same small-test check, and its result is final. It counts, and the result is also
given with no edit corrected.

A gap list is in order of first mention, and is final before it is drawn. At most
ten gaps count for an answer: a longer list is shuffled with Python's
`random.Random(number).shuffle`, the number as its two-digit text, and its first
ten are taken. Gaps out of scope or not checkable keep their places. The ten
decide condition 3, and the result over every gap is reported beside it.

A gap is in scope when the expected subject names the behaviour, or when the test
file already has a case for that function or rule. Others are counted apart.

One edit to each project that its tests are known to catch runs first, to show
that the setup notices a break.

## What counts as helped

The page is kept when all of these hold:

1. Every **after** answer is yes on A1 to A5.
2. No gap that an **after** answer calls confirmed is false, whether or not it is
   in scope or among its ten.
3. Over all files, **after** has at least as many true gaps in scope as
   **before** and no more false ones, and is better on one of the two, or on the
   number of yeses in A1 to A5.

Anything else is reported as *did not help*, with the files where it did and did
not. A better A1 to A5 alone is a clearer answer, not evidence of finding more.
Time, tokens and cost are reported and decide nothing.
