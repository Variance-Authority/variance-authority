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
Then read the code and note where the two differ. Each difference is a question:
a defect, a reasoned trade-off, or a better idea than the one you wrote. A pin
answers it only as "the code does this today".

Write the requirement as rules, then one example per rule, then the open
questions. An example is a case: a starting state, one act, one expected
result. A rule with no example has no test yet; an example with no rule is a
pin. An open question is asked, or the smaller behaviour is chosen and named.

A bug report is a requirement already broken. It starts from a red test that
reproduces it, and the fix makes that test pass. The fix names the invariant:
what the maintainer changed is what the test asserts.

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

Each test fails when its own transition is broken, and only then. The move pays
from three states up, on code that holds state; a pure function, or a state
the types already make impossible, needs none of it. Past five or so states,
write the events as a sequence a generator walks, and assert the invariant
after every step, rather than one test per cell.

## Find what the code must keep true

An invariant is a fact every run keeps. Find them in order of trust:

1. The contract the code declares: its types, its docs, its error paths.
2. Relations between two runs, which need no expected answer: a round trip
   gives the input back, running twice equals running once, the order of
   independent inputs does not matter, a cached result equals a fresh one.
3. What the suite already asserts. List those assertions with their lines:
   that list is the inventory, and a new test comes from the gap against it.
4. What recorded values suggest, such as an argument that is never empty. That
   is a hypothesis, kept only once a break shows a test noticing it.

Assert an invariant at the boundary whose signal establishes it, as the skill's
[reminder](../SKILL.md#reminder-of-opportunities-and-best-practices) says, and in a state machine after each transition. If a refactor that keeps
behaviour would turn the test red, the assertion reads the implementation, not
the contract. If the effect shows nowhere, make it observable first:
[observability](observability.md).

## Show the test notices a break

Entering a region proves nothing. A claim stands on one of three rungs, and it
names the rung it ran:

- **Reached:** a test entered the region. `covering` says this.
- **Checked:** an assertion reads a value the region produced. You follow it
  in the test and its story, and cite the line.
- **Broken:** you broke the region, ran the test, and saw it fail, as
  [after the change](../SKILL.md#after-the-change-what-it-left-unpinned) says.

Break what you claim to protect. If breaking the whole region turns the test
red but breaking the branch you named does not, the assertion is too coarse;
narrow it. For a real bug, revert the fix: the test fails on the faulty code
and passes on the fixed code. That is the strongest rung, because a real fault
need not resemble any line you would think to break.

A test that enters code and asserts nothing about its result is entering, not
checking. A crash can still notice a break; say so, and call it the weak
oracle it is.

## Write it to be read

A reader decides from the test alone whether it is right. So:

- **One behaviour per test**, with as many assertions as that one outcome
  needs. Two behaviours are two tests, so a failure names one.
- **The name is a sentence of the behaviour**: "an expired token is refused",
  not "test validate 3". With the table above, it names the edge.
- **Arrange, act, assert, in that order**, with one act.
- **No logic in the test**: no loop, branch or computation of the expected
  value. A test that computes its answer repeats the code's mistake.
- **Literal expected values.** The expected total is written as `42`, not
  derived from the input the way the code derives it.
- **Repetition over indirection.** A helper hides setup the reader needs to
  judge the case; share only what no case varies.
- **A snapshot is a record, not a requirement.** It says the output did not
  change, never that it is right; accepting one decides nothing.

## A test of a user interface

The same rules, at the boundary a person sees:

- A test covers one experience: a goal, the state it starts from, and the
  outcome the person gets. Name it so: "submitting valid billing reaches
  payment".
- Assert what a person perceives: a role, an accessible name, text, a URL, a
  dialog. Query by role, label or text first; a test id is the last resort.
- Before writing the test, list every place the action can end: success, a
  validation error, a sign-in interrupt, an empty or failed result, a dialog
  over the page. Take them from the requirement and the handlers, not from one
  run. The test expects one, and when it fails it says where the app went
  instead, or the failure leaves you reading the page to find out.
- Put the queries and mechanics of a complex part, such as a form, a
  combobox or a dialog, behind one object named for it, whose methods are what
  a person can do there. A simple control needs none. Expectations stay in the
  test, so the object reads as what the part offers, not as a bag of
  selectors.
- Reach a precondition through the app's own entry: an API call, seeded data,
  a state the app can be started in. Drive the UI only for the experience
  under test.
- Say which part an assertion reads, so a test written against one part does
  not pass because another part showed the same text.

Waiting and absence follow the skill's
[reminder](../SKILL.md#reminder-of-opportunities-and-best-practices): wait for
a positive sign that the answer arrived, never a fixed sleep, and check an
absence only after it.
