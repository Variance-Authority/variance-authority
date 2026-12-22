# Read a test file's cases as one plan

Asked what a test file tests, what it misses or how to divide it, judge the
cases as a set. A plan is a small model of the behaviour the file claims, with
every case placed in it. You draw it; `variance` supplies the facts.

## Choose the form by what varies

Take two neighbouring cases and ask what changed between them.

| What changes | Form |
|---|---|
| The input, on one axis | A partition: a list of classes |
| Conditions that meet | A decision table |
| Conditions where the first match answers | An ordered list of rules |
| What happened before | A [state chart](#draw-a-state-chart) |
| The state the cases arranged before they acted: a model, a flag, an environment | The form of the calls, with the [arranged state](#place-each-case-at-its-arranged-state) as one more axis |
| Who acts, and in what order | A sequence |
| Nothing: one statement over all inputs | A law: [what the code must keep true](writing.md#find-what-the-code-must-keep-true) |
| Nothing: one path to its end | A list of steps |
| The subject itself | No single model: list the subjects, then take each through the steps below on its own |

A cell is what the form lists: a class, a row, a transition, a step. A few cases
on one axis whose names already list the classes need no drawing: say so, and
still look for the class that is missing.

## Draw it, then correct it

1. **Draft from the names.** Split each into given, when and then, and leave a
   blank blank. Cases that share a *when* and vary the *given* make a partition
   or a table. A *given* that is another case's *then* is a transition.
2. **Check the subject in the assertions.** What they read is the subject; a
   name may describe only the stimulus. `ask test-claims` sets one case's name
   beside what it ran and the assertions recorded for it; where none were
   recorded, read them in the test. Correct the form if the subject moved.
3. **Place every case**, in one cell or more, by the input it gives and what it
   asserts, and write it down by its title. A title can claim more than its
   input covers. List the cases that fit nowhere as unplaced. Count both against
   the cases the runner lists: none is dropped to make the model neat.
4. **Correct the axes.** Read the source for conditions no name mentions. A
   recorded [story](../../variance-authority/references/story.md) and `grow`'s
   Values section show the values the cases handed over. Then find the
   [state each case arranged](#place-each-case-at-its-arranged-state). Say
   where a cell no name gave came from: the record, the code or the
   requirement.
5. **Look beside the file** before you call a cell open:
   `variance covering --file <source> --function <name>` names the other tests
   that enter the function, and `--line <a>-<b>` only those that enter the
   cell's own lines. Open the ones that could hold the cell, and write down the
   file and the case whose input and assertion fill it. Entering the function is
   not holding the cell.
6. **Confirm what is left** with a break that applies only in that cell. In a
   table, guard it by every condition of the row: a break of the whole region
   is caught by a case for any one of them. Run this file, then every test
   `covering` named, paging with the `--offset` it prints until none is left.
   A test that loads the package's built output does not run a break in the
   source: build it again first, or the row stays a question. Read how each run ended, not only its list of cases: a run
   can fail with every case passing, on an unhandled error or a crash. Copy the
   title of a case that fails; it holds the cell. Then restore the source and the record as
   [`proves`](../SKILL.md#see-which-regions-a-test-would-not-notice-broken)
   says of a break by hand.

## Write every miss in one ledger

Your answer names what the file misses in one table, and nowhere else:

| # | Untested behaviour | Evidence | Mark |
|---|---|---|---|

A row is one behaviour of the code, under the condition you name. Write a row
for each of these, wherever you first noticed it:

- an open cell of your plan, empty or marked "—" in its table;
- a case whose assertion would still pass with a wrong behaviour: "passes if
  the callback never ran", "a pan that goes too far still passes". The row is
  the behaviour that would go wrong;
- a region `grow` lists as unwalked, "no case runs it";
- an input class no case handed, from a story or `grow`'s Values;
- a part of a test Values says no noted value needs, such as one member of a
  list, with the input it computed;
- a cell that one arranged state has cases for and another does not. Its break
  is guarded by that state, as a table row's is by its conditions.

Prose elsewhere in the answer points to a row by its number, and does not name
a miss of its own. Each row has one mark:

| Mark | When |
|---|---|
| Confirmed | With the break in, this file and every test `covering` names for the lines it changed ran, and each run succeeded as a whole. Every suite answered `covering`: one it reports not loaded or older leaves the row a question. Give the break |
| Held elsewhere | A case in another file fills it, read in step 5 or seen failing in step 6. Give the file and the case, for each row on its own. "Other tests" or a package's name is not a mark |
| A question | Anything else. Say which: *what is right here?*, when no source states the outcome, or *does a test notice?*, when the break was not run, only some of those tests were, or you cannot name the case that holds it |

For a confirmed cell with a known outcome, put the
[test boundary](writing.md#choose-the-test-boundary), the `covering` evidence
and the nearest recorded case's file and full title in the Evidence column.
If `covering` gives no case at that boundary, say so.

"Not covered", "never runs" and "no case runs it" are evidence, not a mark: a
row whose break you did not run is *does a test notice?*, with that evidence
beside it. That includes a break you could not run, such as one that needs a
dev server.

A run that failed with no failing case did notice the break, so the row is not
confirmed. If the failure is a side effect of how you wrote the break, such as an
error it leaves unhandled, change the break so that only the row's behaviour
differs, and run it again. If the failure stays, the mark is *does a test
notice?*, with what failed: no case states the behaviour.

Before you answer, read your answer from the top for any sentence that says
something is missing, untested, never run, held elsewhere or would still pass,
and any "—" in a table. Each one is a row with a mark, or points to one.

The code can show that a cell exists, not what is right in it. A cell excluded
on purpose carries its reason. A plan counts no percentage.

This plan of a parcel price is a table, because weight and destination meet:

| | Home | Abroad |
|---|---|---|
| Up to 2 kg | "charges the flat rate" | Row 1 |
| Over 2 kg | "adds a fee per extra kilo" | Row 2 |
| No weight | Row 3 | Row 3 |

Unplaced: "formats the price", which belongs to the formatter's tests.

| # | Untested behaviour | Evidence | Mark |
|---|---|---|---|
| 1 | Up to 2 kg abroad charges the flat rate | No case in this file | Held elsewhere: `checkout.test.ts`, "ships a book abroad" |
| 2 | Over 2 kg abroad adds the fee | Function test. `covering` shows `price.test.ts`, “adds a fee per extra kilo”, runs the weight check in `price.ts:19` | Confirmed: with the fee dropped only abroad, every test passes |
| 3 | A parcel with no weight | No case, no requirement | Question, what is right here: refused, or the flat rate? |

## Place each case at its arranged state

Inputs are what a function was handed. The state a case set up before it acted
is a second kind of axis: a cache model, a feature flag, a mock's answer, a
render environment. Names spell it only sometimes. Take its values from these
sources, in this order, and name the source beside each value:

1. **What the code read**, a `varianceBreadcrumb`: `variance covering --file
   <source> --function <name>` prints it on each case, and `--read` keeps the
   cases by it.
2. **What the case said**, a `variancePrecondition`: the same answer prints it,
   and `--where` keeps by it. A case whose read differs from what it said is
   placed by the read: [case preconditions](../../variance-authority/references/case-preconditions.md).
3. **What setup handed to a function that configures**, such as
   `configureCacheModel(asyncLocalStorageModel)` in a describe body or a
   `beforeEach`: a value at its file and line. A call in a describe body runs
   as the file loads, outside any case's
   [story](../../variance-authority/references/story.md), so read the setup
   and say how long what it sets lasts. The story confirms the value: the case
   enters the functions of the model, flag or environment it ran under. A case
   with no such call in its setup is at the default only when its story enters
   the default's functions; otherwise its state is unknown, and the answer
   says so.

Place each case at its state and its input class. `grow`'s Values pool what
every case handed, whatever its state, and may name a handed function only as
`function`: a class there says nothing of the state it was handed under.

Your answer names the arranged state and its source, or says in one line that
the cases arrange none. A state the code keeps itself, such as a machine's
phase, is not arranged: it goes in a [state chart](#draw-a-state-chart). The
plan holds the cells once for each state, and a behaviour one state's cases
check is a question for the other's.

## Divide the file by the plan

| The plan shows | The move |
|---|---|
| Groups along the main axis | One describe to a group, named for it |
| Several subjects of one module | One file, a describe to a subject |
| A subject another module owns | That module's test file |
| Many cases in one cell | Two rules that were mixed, a table of inputs, or cases to collapse, as [hold a test against what its name says](../SKILL.md#hold-a-test-against-what-its-name-says) decides |
| An axis another module owns | Its cells go to that module's tests; here, only where the axes meet |
| A confirmed cell with a known outcome | A test to write. Name the cell, the outcome, its source, [the test boundary](writing.md#choose-the-test-boundary) and the nearest recorded case to start from |
| *Does a test notice?* | A break to run, before a test is written |
| *What is right here?* | A question for a person, never a test of what the code does today |

Say which describes or files follow, or that the file stays as it is.

## Draw a state chart

Much code keeps state without saying so. Signs of it:

- Several flags read together, such as `loading && !error`.
- One status value switched on in more than one place.
- Fields that are set or empty together.
- A call order the code depends on: `open` before `read`, `init` before use.
- A guard that refuses work: "not ready", "already closed", "disposed".

Write the chart as a table: its states as rows, the events that reach it as
columns, and in each cell the state it goes to, or *refused*. An empty cell is a
question, not a gap to fill from the code: a table read off the code only
restates it. Check it against the requirement.

Cases already written are placed in those cells. For tests not written yet, the
table gives them:

- One test per legal transition, named for its edge: "from open, on close, goes
  to closed".
- One test per refused event a caller could plausibly send: "a closed reader
  refuses read".
- An invariant that holds in every state, asserted after each transition, such
  as "a closed stream holds no handle".

Each test fails when its own transition is broken, and only then. Draw none
where there is no state to track: a pure function, a flag read in one place, or
a state the types already make impossible.

## Check a transition with an executable plan

Pick a decision with an expensive wrong outcome that the recorded cases leave
in doubt. Use `variance story --file <file> --name <case>` to seed a sequence
from a real run. Keep the case name, recorded revision and values that matter.
Use the requirement to derive what must hold if a later action repeats, races
or loses access to evidence.

1. Give each modeled action a real entry point, its input or evidence, and
   the output it commits before the next action can observe it. Split an action
   wherever a caller could see partial work. Write the bounds and assumptions
   beside the model, including failures and input combinations it omits.
2. Write the expected result independently of the policy being checked.
   With TLA+, require TLC to reject one plausible wrong policy for the invariant
   you named. Export a small set of witnesses that includes the disputed
   transition under the passing policy.
3. A file-level or `describe`-level test comment can hold a short plan or point
   to an executable model file. Verify the declared plan outside the runner
   with a pinned toolchain and check that any committed witnesses are current.
   Run the witness replays by path in CI. Tests consume the concrete inputs
   and assert real outputs through the entry points from step 1.
4. Verify that a replay notices a real break. Run it before the production
   fix, or use a scratch checkout to break just the relevant decision.
   Read the failing assertion, restore the decision, and rerun. Use
   [`proves`](../SKILL.md#see-which-regions-a-test-would-not-notice-broken)
   to check the test against a change it claims to notice.
5. Keep the checked revision, commands and outcome where a reviewer can
   replay them. If a later revision disagrees, compare the action and
   observation to the requirement before changing either the model or the
   assertion. Regenerate witnesses after a contract change. Report bounded
   reachability separately from recorded execution and test grades.

## Where the plan is kept

Nowhere, by default: the describes and the case names carry it. A comment at the
top of the file holds only what they cannot say: a chart, stale when its case
titles and the file's differ, or an excluded cell, stale when a case fills it or
its reason no longer holds. Check that comment whenever you edit the file.
