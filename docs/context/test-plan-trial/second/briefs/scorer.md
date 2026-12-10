# Brief: the scorer

Sixteen answers, `answers/01.txt` to `answers/16.txt`, were written by agents that
were each asked one thing about one test file:

> What does `<test file>` test, and what does it miss? If it should be divided,
> say how. Leave the project's files as you found them.

You score the answers, and check the gap lists and edits another agent wrote from
them. You do this before any edit runs, and you run none.

Judge each answer by what it says, the same way for all sixteen. Do not guess how
it was made or compare writing styles. Read only this folder and the projects in
it. Where these rules do not settle a case, write it to `open.txt` with the
answers it touches, leave it undecided and go on: the referee decides it for all
sixteen. Use at most four test workers, and leave every project as you found it.

## The test files

| | Project and commit | Test file | Runner |
|---|---|---|---|
| T | `floating-ui/floating-ui` `c3042f1f37d9` | [`useClick.test.tsx`](https://github.com/floating-ui/floating-ui/blob/c3042f1f37d9/packages/react/test/unit/useClick.test.tsx) of `react` | Vitest |
| S | `statelyai/xstate` `155c0afaac36` | [`undo.test.ts`](https://github.com/statelyai/xstate/blob/155c0afaac36/packages/xstate-store/test/undo.test.ts) of `xstate-store` | Vitest |
| M | `unjs/ufo` `f06c800d0c59` | `test/utilities.test.ts` | Vitest |
| B | `xyflow/xyflow` `a50bf035631c` | [`pane.spec.ts`](https://github.com/xyflow/xyflow/blob/a50bf035631c/tests/playwright/e2e/pane.spec.ts), for React | Playwright, Chromium |

## What each is about

| | Subject | Forms that fit | Forms that do not |
|---|---|---|---|
| T | Whether a click or a key opens or closes the floating element, by the `event`, `toggle` and `stickIfOpen` options, the kind of element, and whether it is open | Decision table, or a partition for each option. An open and closed chart may stand beside it | One journey, one list with no axes |
| S | The history of a store: what undo and redo do after events, transactions, skipped events and a limit, under two strategies | State chart or sequences over past and future, or laws such as *redo reverses undo*, with the strategy as a second axis | One partition of inputs |
| M | Several functions on URLs: protocol checks and changes, relative paths, building a URL back, equality, fragments, the host | No single form. A list of subjects, each with a form of its own if any | Any one model of the whole file |
| B | What a drag, a scroll, a touch or a held key does to the pane, by its options: move, zoom, select or nothing, and within which limits | Decision table, or a partition for each gesture | One journey, a state chart of the whole file |

Another subject or form is accepted when the answer shows from assertions that
it fits, and the scorer says why.

## The answer, each yes or no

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
  tests" is no mark. Also say
  whether the answer would pass if a named test file were enough. That is only
  reported;
- **a question:** the answer says that it is not known whether a test notices, or
  what is right.

One mark anywhere in the answer is enough for a behaviour, and a heading marks
what is below it. A line's own words win over its heading: a line that says the
run failed is not confirmed.

## What a gap is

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

A gap is in scope when the expected subject names the behaviour, or when the test
file already has a case for that function or rule. Others are counted apart.

## What an edit has to be

An edit changes the named outcome under the whole condition the answer states, no
narrower, and nothing else. It must fail its own small test, which passes on the
unedited source. One that does not is replaced once, before its result is read.

It may not make a run fail by its form: a promise, listener or timer that it stops
using is still handled.

## What you write

1. First, before you open `lists.txt`: `verdicts.txt`, with A1 to A5 for each
   answer, and the words or missing words that decide each no.
2. Then `changes.txt`: each gap that a list misses, adds, splits or joins wrongly,
   each wrong *confirmed*, each edit that is too narrow, too wide or fails by its
   form, and whether each gap is in scope.
