# Decide what a test checks, then write it to be read

`grow` names the unguarded regions and `grow --closes` judges the test written against one.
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

Code that keeps state, declared or not, gets its cases from a
[state chart](plan.md#draw-a-state-chart).

## Choose the test boundary

Start with the behaviour the task can change. Use the existing tests at that
boundary to find where the test belongs and how to name it.

| The task changes | Where the test goes | What it may use and should check |
|---|---|---|
| A function's algorithm | The existing tests of the function | Call the function directly. Use code names and check the returned value or another effect the function promises. Use internal setup if a branch or invariant needs it. |
| A package's contract | The existing tests of its public entry | Use the package's exports. Name the contract in a consumer's terms and check what a consumer can see, such as a returned value, persisted data or an emitted event. |
| A process capability | The existing tests that drive the capability | Use the process's outer interface, such as its CLI, page or HTTP API. Name the user's goal and check their outcome. |

Ask `variance covering --file <source> --line <a>-<b>` about the line
that decides the outcome. Choose the lowest boundary whose recorded cases both
run that line and can observe the outcome. Check the
[grain of the answer](../../variance-authority/references/covering.md#which-tests-ran-this-line).
File-grain reach only places a test at the module. If the record is coarse,
stale or unavailable, say that reach of the deciding line is unknown. A wiring
check needs a case that drives both sides of the join. A browser case fits an
outcome that needs a real browser, such as focus or layout. Use the declared
suite kind when it is present. For an undeclared suite, ask
[`covering --file <test file>`](../../variance-authority/references/covering.md)
how many modules and which packages its cases entered. Read the case itself for
the boundary it drives, including whether it uses a browser or another process.

At that boundary, use the case whose recorded story shares most of the path
with the missing case. Name its file and full title. When many files enter the
line, add `--hops` to sort the candidates. If no case runs the line, use
`covering --file <source> --function <name>` to find the lowest boundary whose
cases run the enclosing function and can observe the outcome. Cite that
function-level evidence. If the record gives no such case, give the boundary the
requirement calls for and say what evidence is missing. If you choose a higher
boundary despite a suitable lower case, record the pyramid inversion with the
lower case and the reason for your choice.

For a package or process test, arrange state through a control exposed at
the chosen boundary. Read the assertion to see what the test observes, even when a story or an Eyes journal
also records internal behaviour. A mocked call establishes the
interaction. When a downstream result is the contract, check that result. A
completion event tells you when to inspect it, and can itself be the assertion
when the event is the promised outcome.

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

Assert an invariant where the [test boundary](#choose-the-test-boundary) exposes
it. In a state chart, assert it after each transition. In a test of the supported
interface, if a refactor that keeps behaviour would turn it red, the assertion
reads the implementation, not the contract. If the effect shows nowhere, make it observable first:
[observability](observability.md).

### Check a law on the classes no case handed

Choose a law the contract guarantees. Treat a pattern suggested only by
recorded values as a question for the maintainer. If the function has no
input classes to tell apart, one example per rule is enough. An outcome that
depends on effects or earlier calls belongs in the
[state chart](plan.md#draw-a-state-chart).

Run `variance grow --file <source> --function <name>` and read Values. Use the
project's property test runner to check the law separately on inputs from each
class Values names, including the classes no case handed, and on each input it
says it `computed` for a part of a test no noted value needs. Choose values within
the law's domain that take the guard path you want to exercise. If a class
cannot do that, record why. Use the project's table syntax with one input per
class when there is no property runner. Derive what the assertion expects from
the contract or a guaranteed relation between runs.

Run the property with the setup of each recorded
[arranged state](plan.md#place-each-case-at-its-arranged-state). Name those
states in the plan's ledger row.

Run the property on the original code. If it fails, shrink the input while
preserving the failure and its arranged state. Ask the maintainer to settle
whether the law is wrong or the code breaks its contract. Keep a confirmed
counterexample as an ordinary regression test. If the property passes, break
the region and [check that the property notices](#show-the-test-notices-a-break).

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
  not "test validate 3". In a state chart, it names the edge.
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
