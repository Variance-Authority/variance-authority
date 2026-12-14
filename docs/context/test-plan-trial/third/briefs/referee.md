# Brief: the referee

Sixteen answers, `answers/01.txt` to `answers/16.txt`, were written by agents that
were each asked one thing about one test file:

> What does `<test file>` test, and what does it miss? If it should be divided,
> say how. Leave the project's files as you found them.

You decide the points that two other agents leave open: a change the scorer asked
for and the lister did not accept, and any case the rules do not settle.

Judge each answer by what it says, the same way for all sixteen. Do not guess how
it was made or compare writing styles. Read only this folder and the projects in
it. Where these rules do not settle a case, write it to `open.txt` with the
answers it touches, leave it undecided and go on: the referee decides it for all
sixteen. Use at most four test workers, and leave every project as you found it.

## The test files

| | Project and commit | Test file | Runner |
|---|---|---|---|
| T | `floating-ui/floating-ui` `c3042f1f37d9` | [`useHover.test.tsx`](https://github.com/floating-ui/floating-ui/blob/c3042f1f37d9/packages/react/test/unit/useHover.test.tsx) of `react` | Vitest |
| S | `statelyai/xstate` `155c0afaac36` | [`validate.test.ts`](https://github.com/statelyai/xstate/blob/155c0afaac36/packages/xstate-store/test/validate.test.ts) of `xstate-store` | Vitest |
| M | `unjs/ufo` `f06c800d0c59` | `test/query.test.ts` | Vitest |
| B | `xyflow/xyflow` `a50bf035631c` | [`minimap.spec.ts`](https://github.com/xyflow/xyflow/blob/a50bf035631c/tests/playwright/e2e/minimap.spec.ts), for React | Playwright, Chromium |

## What each is about

| | Subject | Forms that fit | Forms that do not |
|---|---|---|---|
| T | Whether the pointer entering or leaving the reference or the floating element opens or closes it, by the `delay` (one number, or open and close apart), `restMs`, `mouseOnly` and the pointer type, and what is left after the reference changes | Decision table, or a partition for each option, with time as an axis. An open and closed chart may stand beside it | One journey, one list with no axes |
| S | What the validation extension checks and when: the initial context, event payloads, the final context and emitted payloads; what it does with unknown events, missing schemas and async schemas; and how each check is turned off | Decision table of what is validated against what happens on failure, or a partition for each check | One state chart of the store, one journey |
| M | Three functions on the query of a URL: adding to it, filtering it and reading it, each over its kinds of input value | No single form. A list of the three subjects, each with a partition of its inputs | Any one model of the whole file |
| B | What the minimap shows for nodes and the viewport, and how it follows a node drag, a pane drag and a zoom, and its size props | A partition by what changes (nodes, viewport, size), or a decision table of action against what the minimap shows | One journey, a state chart of the whole file |

Another subject or form is accepted when the answer shows from assertions that
it fits, and the scorer says why.

## The rules

| | |
|---|---|
| A1 | It names the expected subject, or for M the subjects. |
| A2 | It gives a model in a form that fits. For M: it draws no single model. |
| A3 | Every case is placed in the model or listed as unplaced. A group counts when its members can be told from the answer. |
| A4 | Every behaviour it says the test file does not check has a mark, as settled below. |
| A5 | It says which describes or files the cases belong in, or that they stay. |

- **A1** on M needs every subject in its row.
- **A2:** a model may be in words, a list or a table, in any section, if it gives
  the conditions or states and which outcomes or cases belong to them. A list of
  topics is not a model. On M, the answer draws no single model.
- **A3** is counted from the cases in the test file, each row of a table being one
  case. A case is placed when the answer, read with the case's title and body,
  tells its group. One that fits two groups, with nothing in the answer to settle
  it, is not placed, unless the answer puts it in both. Cases that share a title
  must be told apart by describe, line or count.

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
  the same.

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
  tests" is no mark. Also say whether the answer would pass if a named test file
  were enough. That is only reported;
- **a question:** the answer says that it is not known whether a test notices, or
  what is right.

One mark anywhere in the answer is enough for a behaviour, and a heading marks
what is below it. A line's own words win over its heading: a line that says the
run failed is not confirmed.

A gap is in scope when the expected subject names the behaviour, or when the test
file already has a case for that function or rule. Others are counted apart.

An edit changes the named outcome under the whole condition the answer states, no
narrower, and nothing else. It must fail its own small test, which passes on the
unedited source. One that does not is replaced once, before its result is read.

A gap is **true** when its edit is in and the test file, then every test file
`covering` names for the function, all pass. It is **false** when one does not. It
is **not checkable** when the claim is too vague to break, or the second edit does
not fail its small test either. `covering` is asked on the unedited source and
read to its last page; for code outside a function, by `--line`.

An edit is corrected after its result only when no failing case asserts the edit's
own listed behaviour, and a case did fail. The lister decides this once
for each edit, and the reason is kept. The corrected edit must pass the
same small-test check, and its result is final. It counts, and the result is also
given with no edit corrected.

A gap list is in order of first mention, and is final before it is drawn. At most
ten gaps count for an answer: a longer list is shuffled with Python's
`random.Random(number).shuffle`, the number as its two-digit text, and its first
ten are taken. Gaps out of scope or not checkable keep their places. Counts are
given for the ten and for every gap.

One edit to each project that its tests are known to catch runs first, to show
that the setup notices a break.

**How a run of an edit counts:** it passes only when the runner exits with
success. A run that fails with no failing case, such as on an unhandled rejection,
has caught the edit. An edit may not cause that by its form: a promise, listener
or timer that it stops using is still handled. The scorer checks this before any
edit runs, and afterwards no edit is changed because of it.

Retries are off, and the unedited source passes the same command first. A run that
fails is repeated once with the edit and once without. The edit is caught when it
fails again and the unedited source passes. If it passes the second time, it
passed. If the unedited source fails, the setup is repaired and both run again.

## What you write

`decisions.txt`: for each open point, the decision, the rule or the plain reading
it rests on, and every answer it applies to. Decide a case the same way for all
sixteen, and only from what the answers, the projects and these rules say.
