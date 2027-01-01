# Our promises

These are the promises [Variance Authority](README.md) makes about its answers:
which tests it may skip, what it says when it does not know, and what an approval
covers. Each one comes with an example of what would break it. Each is
linked to a model written in [TLA+](https://lamport.azurewebsites.net/tla/tla.html),
a language for describing a system precisely enough for a program to check every
state it can be in.

A promise says what we hold the product to. Where we know that it falls short,
[this page says so](#where-the-product-falls-short-today).

You can use this page to judge a tool whose mistakes are hard to see. A test that
was skipped by mistake leaves the run green. So we write down what must be true,
and let a program look for a way to break it.

## From a promise to a check

Take one promise: **the budget bounds the rest**. You can
[give a local run a time budget](test-an-edit.md#the-loop-an-agent-runs-after-each-edit). A test file you edited runs
whatever it costs, and the other tests run only while they fit.

The [model](../tools/tla-test-plans/evidence/BudgetAdmission.tla) states the
first half as one rule. Once the plan is published, every test file the change
edited is among the files that run:

```text
EditsRun == published => Touched \subseteq state.runs
```

The checker, TLC, tries every kind of edit in the model and finds no state that
breaks the rule:

```text
Model checking completed. No error has been found.
17 states generated, 17 distinct states found, 0 states left on queue.
```

A check that never fails shows little. So the model also holds wrong versions of
the plan. One of them treats an edited test like any other: it has to be known
to the plan, and it has to fit the budget. TLC finds a case where that goes wrong.
You write a new test file that the plan has not heard of. The plan runs another
test, `near`, and leaves a third, `far`, for CI. Your new file is in neither list
(the output is shortened):

```text
Error: Invariant EditsRun is violated.
State 3: <Plan>
state = [ edit |-> "new",
  collection |-> FALSE,
  runs |-> {"near"},
  phase |-> "planned",
  left |-> {"far"} ]
```

The model is not the product, so the cases TLC lists from the right version are
then [run against the real code](../packages/cli/src/commands/select-budget-contract.tla.test.ts),
and the answers must match. Every model below has wrong versions that must fail
and at least some cases that run against the real code.

In the tables, a promise links to its full text, which is the one we hold to. The
second column is one example of breaking it. The last column links to one model
that checks the promise, or a part of it. Some promises are checked by several, all in
[one folder](../tools/tla-test-plans/evidence).

## Choosing which tests run

| Promise | It is broken when | Model |
| --- | --- | --- |
| [Skip only on evidence](../tools/tla-test-plans/promises/skip-only-on-evidence.md) | A test your change concerns is skipped, though nothing showed it was safe to skip. | [SourceGraphSelection](../tools/tla-test-plans/evidence/SourceGraphSelection.tla) |
| [Nothing is lost silently](../tools/tla-test-plans/promises/nothing-lost-silently.md) | A changed file can fail a test, and the output names neither. | [SelectionHandover](../tools/tla-test-plans/evidence/SelectionHandover.tla) |
| [Every run has a reason](../tools/tla-test-plans/promises/every-run-has-a-reason.md) | You edit one function, and a test that never runs it is run with no other reason. | [SelectionLoop](../tools/tla-test-plans/evidence/SelectionLoop.tla) |
| [Evidence belongs to the text it was made from](../tools/tla-test-plans/promises/evidence-belongs-to-its-text.md) | An edit breaks a test, you commit the edit, and the next run skips that test. | [SelectionLoop](../tools/tla-test-plans/evidence/SelectionLoop.tla) |
| [The best signal available answers](../tools/tla-test-plans/promises/the-best-signal-available.md) | There is no recorded run yet, and the whole suite runs although imports could have answered. | [SelectionHandover](../tools/tla-test-plans/evidence/SelectionHandover.tla) |
| [A doubt adds no tests](../tools/tla-test-plans/promises/a-doubt-adds-no-tests.md) | A changed file that nothing connects to a test runs the whole suite. It should be named, and run no test. | [SelectionOutsideReach](../tools/tla-test-plans/evidence/SelectionOutsideReach.tla) |
| [A pull request runs its own tests](../tools/tla-test-plans/promises/a-pull-request-runs-its-own-tests.md) | You edit a page of documentation, and a test runs because of a commit somebody else merged yesterday. | [OwnChange](../tools/tla-test-plans/evidence/OwnChange.tla) |
| [The main branch stays green](../tools/tla-test-plans/promises/the-main-branch-stays-green.md) | The main branch skips tests too, so a failing test that a pull request left out is never run. | [SourceGraphSelection](../tools/tla-test-plans/evidence/SourceGraphSelection.tla) |
| [The budget bounds the rest](../tools/tla-test-plans/promises/the-budget-bounds-the-rest.md) | The test you edited is left out because it is slow, or another is left out and not named. | [BudgetAdmission](../tools/tla-test-plans/evidence/BudgetAdmission.tla) |

Two of these pull against each other when nothing connects a changed file to a
test. That is no evidence that a skip is safe, and running everything each time
would make every pull request wait. We chose the shorter wait: the file is to be
named, no test runs for it, and the full run on the main branch shows what was
missed only if a test fails there.

[What a skipped test promises](selection-safety.md) explains how these work in a
run, and lists the dependencies that no recording shows.

## Reading what a run recorded

| Promise | It is broken when | Model |
| --- | --- | --- |
| ["Nobody looked" is said](../tools/tla-test-plans/promises/nobody-looked-is-said.md) | A line that no run has measured since it was edited is shown as a line no test runs. | [CoverageReport](../tools/tla-test-plans/evidence/CoverageReport.tla) |
| [Answer what can be answered](../tools/tla-test-plans/promises/answer-what-can-be-answered.md) | The record is out of date for one file, and all of it is thrown away. | [RunInPart](../tools/tla-test-plans/evidence/RunInPart.tla) |
| [A run speaks only for what it reached](../tools/tla-test-plans/promises/a-run-speaks-only-for-what-it-reached.md) | You run one test of a file, and the others in it then look as if they run no code. | [RunInPart](../tools/tla-test-plans/evidence/RunInPart.tla) |
| [Every row names the run it came from](../tools/tla-test-plans/promises/every-row-names-its-run.md) | One test of a file runs, and the record dates the whole file to that run. | [RecordMove](../tools/tla-test-plans/evidence/RecordMove.tla) |
| [An answer is read from one version](../tools/tla-test-plans/promises/an-answer-is-read-from-one-version.md) | A new run is written while a page loads, and two figures on the page contradict each other. | [SweepHistoryRead](../tools/tla-test-plans/evidence/SweepHistoryRead.tla) |

## Splitting a run and merging

| Promise | It is broken when | Model |
| --- | --- | --- |
| [Every file has one place](../tools/tla-test-plans/promises/every-file-has-one-place.md) | A test file falls between two parallel jobs, runs in neither, and the build is green. | [ShardSelection](../tools/tla-test-plans/evidence/ShardSelection.tla) |
| [Only parts of one run are joined](../tools/tla-test-plans/promises/parts-of-one-run.md) | Two jobs split the files by different timings, and their results are joined as one run. | [ShardFold](../tools/tla-test-plans/evidence/ShardFold.tla) |
| [The merge queue is fast](../tools/tla-test-plans/promises/the-merge-queue-is-fast.md) | Your pull request passed, the main branch changed other code, and the queue runs your tests again. | [QueueReuse](../tools/tla-test-plans/evidence/QueueReuse.tla) |
| [A break comes with its revert](../tools/tla-test-plans/promises/a-break-comes-with-its-revert.md) | The main branch fails because of an unreliable test, and the tool opens a revert of a merge that did nothing wrong. | [MainlineRevert](../tools/tla-test-plans/evidence/MainlineRevert.tla) |

## Checking tests and reviewing images

| Promise | It is broken when | Model |
| --- | --- | --- |
| [Entering is not checking](../tools/tla-test-plans/promises/entering-is-not-checking.md) | A test is said to protect a function because it calls it, and the function can be broken with every test green. | [TestGrowth](../tools/tla-test-plans/evidence/TestGrowth.tla) |
| [Wait only for a shared place](../tools/tla-test-plans/promises/wait-only-for-a-shared-place.md) | To check your tests, the tool breaks the code in several ways, and tries them one after another although they could run at once. | [ProvesServedText](../tools/tla-test-plans/evidence/ProvesServedText.tla) |
| [Each signal speaks for itself](../tools/tla-test-plans/promises/each-signal-speaks-for-itself.md) | The pixels did not change, so the review says accessibility did not change either. | [VisualEvidence](../tools/tla-test-plans/evidence/VisualEvidence.tla) |
| [An approval holds for what was approved](../tools/tla-test-plans/promises/approval-holds-for-what-was-approved.md) | You approve the image of one component, and another is marked as approved. | [RetainedApproval](../tools/tla-test-plans/evidence/RetainedApproval.tla) |
| [A rate counts the runs that looked](../tools/tla-test-plans/promises/a-rate-counts-the-runs-that-looked.md) | A run never got to a component, and it counts as a run in which the component looked the same. | [SweepHistory](../tools/tla-test-plans/evidence/SweepHistory.tla) |

### Who signs off

Our part is to detect a change, report it and not let it pass unnoticed. A changed
image waits for a sign-off, and who gives it is your decision: a person, CI or an
agent.

## Where the product falls short today

Some of these promises are broken today, the first one included: in some cases a
test that your change concerns is skipped, and nothing in the output says so. For
example, a change to
[a stylesheet imported by a file that was not recorded](https://github.com/Variance-Authority/variance-authority/issues/3414)
can skip the tests that need it. This is one case of several. The ones we know of
are in the
[open bugs](https://github.com/Variance-Authority/variance-authority/issues?q=is%3Aissue%20is%3Aopen%20label%3Abug),
so read that list before you rely on a skip.

Who signs off is not fully your choice yet. With its built-in sign-in,
[Tribunal](tribunal-reference.md#review-invariants), our review service,
[refuses a CI token](https://github.com/Variance-Authority/variance-authority/issues/3444).
The checkbox that accepts a change in a pull request
[ignores a bot](https://github.com/Variance-Authority/variance-authority/issues/3446).

## What these checks do not show

They do not prove that the product is correct.

- **A model is small.** TLC checks every state of the model, and the model has a
  few tests, files and runs. A mistake that needs more of them is not found.
- **A model covers one decision.** Each file says at the top what it leaves out.
  [Some steps of selection](selection-safety.md#some-of-the-safeguards-are-model-checked)
  have no model.
- **Not every rule reaches the real code.** Some models run only a few of their
  cases against it, and some rules are checked in the model alone. That runs wait
  [only for a shared place](../tools/tla-test-plans/promises/wait-only-for-a-shared-place.md)
  is one of those.
- **A model can be wrong.** If the model and the code share the same mistake, the
  check passes.
- **A model trusts its input.** A dependency that
  [no record shows](selection-safety.md#what-no-record-shows) is missing from the
  model as well.

This is why the promises are written as sentences you can test. If you see one
broken, [open an issue](https://github.com/Variance-Authority/variance-authority/issues)
and name the promise.
