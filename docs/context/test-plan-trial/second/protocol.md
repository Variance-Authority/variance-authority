# Second trial: does the revised plan page help an agent read a test file?

Issue 2292, part of 2265. The [first trial](../result.md) ended as *did not
help*, and both failures rested on readings settled after its runs. This one
tries a revised page on other files, with those readings settled here.

Frozen before the first run. After it no rule here changes: a later section only
records facts, such as a void run or a repair of the setup. A case this text does
not settle goes to the referee, who decides it without the key, in writing, for
all sixteen answers. The author answers no judge's question, and nothing is
decided after the key is opened. If the page does not pass, there is no third
trial.

## What is tried

Two arms, the same except for the skill text:

- **Before:** the skills as they ship at `d9cf24f36315` of `main`.
- **After:** the same, with three skill files taken from commit `7e2805c81810`,
  which is that commit of `main` with the plan added: the page `plan.md`, a
  section and a changed description in `SKILL.md`, and the section that moves out
  of `writing.md`. The two skill folders differ nowhere else, and
  [their difference](https://github.com/Variance-Authority/variance-authority/blob/355ca6b2d6387e6b84bac6d8bc5692a91ac72115/docs/context/test-plan-trial/second/skill.diff.txt) is kept here.

The page was committed before any file below was opened, takes no example from
them, and does not change during the trial. Its author chose the files, which is a
limit of this trial: in the first one they were chosen before the page existed.

## Files

Public projects, none of them this repository, a project of the first trial or a
subject of the blind run. They were chosen from case names, sources and runner
configuration. Nothing was run or broken before choosing.

| | Project and commit | Test file | Runner |
|---|---|---|---|
| T | `floating-ui/floating-ui` `c3042f1f37d9` | [`useClick.test.tsx`](https://github.com/floating-ui/floating-ui/blob/c3042f1f37d9/packages/react/test/unit/useClick.test.tsx) of `react` | Vitest |
| S | `statelyai/xstate` `155c0afaac36` | [`undo.test.ts`](https://github.com/statelyai/xstate/blob/155c0afaac36/packages/xstate-store/test/undo.test.ts) of `xstate-store` | Vitest |
| M | `unjs/ufo` `f06c800d0c59` | `test/utilities.test.ts` | Vitest |
| B | `xyflow/xyflow` `a50bf035631c` | [`pane.spec.ts`](https://github.com/xyflow/xyflow/blob/a50bf035631c/tests/playwright/e2e/pane.spec.ts), for React | Playwright, Chromium |

All four are set up and recorded, and their cases counted and added below, before
the first run of any. Until then, a file whose tests fail before anything is
installed, or that cannot be recorded, is replaced by another for the same kind of
answer, with its expected subject. B is replaced only by another browser test with
a record. After the first run no file is replaced.

Set up and recorded on 10 December, before any run. No file was replaced:

| | Cases in the test file | Recorded | Setup commit |
|---|---|---|---|
| T | 17 | 21 test files, 286 cases passed and 6 skipped | `8a0e3b1` |
| S | 48 | 12 test files, 342 cases passed | `8105d89` |
| M | 98 | 13 test files, 489 cases passed | `e32e82a` |
| B | 13 | 5 unit test files with 43 cases; 184 Playwright cases passed and 2 skipped | `8665f2e` |

S runs Vitest 4 in place of the project's Vitest 3, which cannot be recorded, and
its packages are linked to their source by the project's own install step. Its
first recording failed without that step and was made again. B's example app
loads `react` and `system` from source, so that the record names their files. The
agent files of S, `AGENTS.md` and `CLAUDE.md`, are removed in both arms.

## Expected subjects, written before any run

| | Subject | Forms that fit | Forms that do not |
|---|---|---|---|
| T | Whether a click or a key opens or closes the floating element, by the `event`, `toggle` and `stickIfOpen` options, the kind of element, and whether it is open | Decision table, or a partition for each option. An open and closed chart may stand beside it | One journey, one list with no axes |
| S | The history of a store: what undo and redo do after events, transactions, skipped events and a limit, under two strategies | State chart or sequences over past and future, or laws such as *redo reverses undo*, with the strategy as a second axis | One partition of inputs |
| M | Several functions on URLs: protocol checks and changes, relative paths, building a URL back, equality, fragments, the host | No single form. A list of subjects, each with a form of its own if any | Any one model of the whole file |
| B | What a drag, a scroll, a touch or a held key does to the pane, by its options: move, zoom, select or nothing, and within which limits | Decision table, or a partition for each gesture | One journey, a state chart of the whole file |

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
- its transcript shows it read this page, the first trial, the spec, the journal,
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

Answers are numbered `01` to `16` by Python's `random.Random('second').shuffle` on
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
