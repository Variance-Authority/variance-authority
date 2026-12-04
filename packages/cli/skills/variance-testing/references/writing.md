# Decide what a test checks, then write it to be read

`grow` names the holes and `grow --closes` judges the test written against one.
Neither says what the test should assert or how it should read. This page does:
where the requirement comes from, how to find what the code must keep true, how
to show a test notices a break, and the shape a reader can check at a glance.
It is guidance on tests your team writes in its own runner, with its own
assertions; nothing here asks for a library or a format.

## Start from the requirement, not the code

The code says what somebody wrote, not what belongs there. Before you open the
region, write what it promises, from the task, the issue, the docs, the types
and the names: its inputs, its outputs, its errors, and what must not change.

Write it as rules, then one example per rule, then the open questions. An
example is a case: a starting state, one act, one expected result. A rule with
no example has no test yet; an example with no rule is a pin. An open question
is asked, or the smaller behaviour is chosen and named.

Only then read the code, and note where it differs from what you wrote. Each
difference is a question: a defect, a reasoned trade-off, or a better idea than
yours. A pin answers it only as "the code does this today".

A bug report is a requirement already broken, so it starts from a red test, as
the skill's
[reminder](../SKILL.md#reminder-of-opportunities-and-best-practices) says. The
fix names the invariant: what the maintainer changed is what the test asserts.

## Find the state machine the code does not declare

Much code keeps state without saying so. Signs of one:

- Several flags read together, such as `loading && !error`.
- One status value switched on in more than one place.
- Fields that are set or empty together.
- A call order the code depends on: `open` before `read`, `init` before use.
- A guard that refuses work: "not ready", "already closed", "disposed".

Write the machine down as a table: its states as rows, the events that reach
it as columns, and in each cell the state it goes to, or *refused*. An empty
cell is a question, not a gap to fill from the code: a table read off the code
only restates it. The table is your reading of the code and the intent
together, checked against the requirement.

Then the tests follow from the table:

- One test per legal transition, named for its edge: "from open, on close, goes
  to closed".
- One test per refused event a caller could plausibly send: "a closed reader
  refuses read".
- An invariant that holds in every state, asserted after each transition, such
  as "a closed stream holds no handle".

Each test fails when its own transition is broken, and only then. The move does
not pay where there is no state to track: a pure function, a flag that is read
in one place, or a state the types already make impossible. There one example
per rule is the whole of it.

## Find what the code must keep true

An invariant is a fact every run keeps. Find them in order of trust:

1. The contract the code declares: its types, its docs, its error paths.
2. Relations between two runs, which need no expected answer, where the
   contract guarantees them: a round trip gives the input back, running twice
   equals running once, the order of independent inputs does not matter, a
   cached result equals a fresh one. Appending a record twice keeps two.
3. What the suite already asserts: that list is the inventory, and a new test
   comes from the gap against it. For a test with an Eyes journal,
   `ask test-claims` lists its recorded assertions, as
   [the skill](../SKILL.md#hold-a-test-against-what-its-name-says) says; read
   the source for the rest.
4. What recorded values suggest, such as an argument that is never empty. That
   is a hypothesis, kept only once a break shows a test noticing it.

Assert an invariant at the boundary whose signal establishes it, as the
[reminder](../SKILL.md#reminder-of-opportunities-and-best-practices) says, and
in a state machine after each transition. In a test of the supported
interface, if a refactor that keeps behaviour would turn it red, the assertion
reads the implementation, not the contract. If the effect shows nowhere, make it observable first:
[observability](observability.md).

## Show the test notices a break

Entering a region proves nothing. A claim stands on one of three rungs, and it
names the rung it ran:

- **Reached:** a test entered the region. `covering` says this.
- **Checked:** an assertion reads a value the region produced, judged and cited
  as [before you edit](../SKILL.md#before-you-edit-understand-then-turn-it-red)
  says.
- **Broken:** you broke the region, ran the test, and saw it fail, as
  [after the change](../SKILL.md#after-the-change-what-it-left-unpinned) says.

Break what you claim to protect. If breaking the whole region turns the test
red but breaking the branch you named does not, the assertion is too coarse;
narrow it. For a real bug, revert the fix: the test fails on the faulty code
and passes on the fixed code. That is the strongest rung, because a real fault
need not resemble any line you would think to break.

## Write it to be read

A reader decides from the test alone whether it is right. So:

- **One behaviour per test**, with as many assertions as that one outcome
  needs. Two behaviours are two tests, so a failure names one.
- **The name is a sentence of the behaviour**: "an expired token is refused",
  not "test validate 3". With the table above, it names the edge.
- **Arrange, act, assert, in that order**, with one act: the call, or the
  sequence such as a save and a reopen, that is the behaviour.
- **No logic in the test**: no loop, branch or computation of the expected
  value. A test that computes its answer repeats the code's mistake.
- **Literal expected values.** The expected total is written as `42`, not
  derived from the input the way the code derives it. A relation between two
  runs asserts the relation instead.
- **A helper hides noise, never signal.** Signal is what decides the case:
  the input it varies, the act and the expected value. Noise is the rest:
  wiring, defaults, a page object's selectors and steps. A helper pays when
  the test reads as its case and nothing else, and costs when the reader must
  open it to judge the case: pass what decides the case as a visible argument,
  and keep the assertion in the test.
- **A snapshot is a record, not a requirement**: it says the output did not
  change, never that it is right, as the
  [reminder](../SKILL.md#reminder-of-opportunities-and-best-practices) says of
  any baseline.

## A test of a user interface

The same rules, at the boundary a person sees:

- **One behaviour** is one experience: a goal, the state it starts from, and
  the outcome the person gets. **The name** says it: "submitting valid billing
  reaches payment".
- **The requirement** lists every place the action can end: success, a
  validation error, a sign-in interrupt, an empty or failed result, a dialog
  over the page. Take them from the requirement and the handlers, not from one
  run. The test expects one, and when it fails it says where the app went
  instead.
- **One act**: reach the starting state through the app's own entry, such as
  seeded data or a state the app can be started in, and drive the interface
  only for the experience under test.
- **The boundary** is what a person perceives: a role, an accessible name,
  text, a URL, a dialog. Query by role, label or text first; a test id is the
  last resort.
