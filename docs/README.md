# Start with the question in front of you

A reported symptom, a failed test, or a review can start an investigation. Choose the
question in front of you, from identifying uncertainty to making a decision and
retaining evidence for the next change.

## Follow the change cycle

### Find the uncertainty that matters

What pressure, symptom, or risk makes the question worth investigating? Bring a
report or [inspect run history](view.md#what-each-tab-shows) for retries and
changes in recorded suite time, using a share that keeps mainline records.

### State the intended outcome

People decide what should change and which behavior must stay the same.
[Authored tests](on-testing.md#tests-are-feedback-not-inventory) use assertions
to check behavior. A [visual claim](../packages/report/README.md#check-a-run-against-what-you-said-you-were-doing)
names a component or shape and can declare a limit on affected subjects.

### Intervene and observe

[Find the implementation](orientation.md), [check concurrent work](agent-questions.md#route-from-the-evidence)
against a mainline ref, and [run the tests an edit needs](test-an-edit.md) with a
[supported runner](supported-frameworks.md). The [source index](source-index.md)
and [execution record](execution-record.md) provide different readings of the work.
A signed-in `gh` can include open pull requests in the overlap check.

### Account for the effects

Compare the observations with the intended outcome and identify what remains
unobserved. [Investigate a failed or stalled test](path-test-failure.md),
[watch an application](vantage.md#watch-an-application-you-use-by-hand), or
[trace a visual change](explain-variance.md).

### Decide what to do

The owner uses the evidence to accept, revise, seek more evidence, or stop, and
records the decision and its reason. [Review a pull request](path-code-review.md)
or [review a visual change](path-visual-review.md).

### Carry the learning forward

[Publish an execution record](record-lifecycle.md) for another checkout, or
retain [visual history](history.md). Keep the decision and the conditions under
which evidence was produced so the next person can judge whether it applies.

## Work from the same evidence

Before an edit, share the planned file and lines so others can see where work
might meet. At review, share the diff and the run that exercised it, or the
visual report from the harness that produced it. The next checkout can use a
[published mainline record](sharing.md) to focus tests. Over many runs,
[recorded timings and retries](view.md#what-each-tab-shows) or
[retained visual history](history.md) can suggest what to investigate next.

[Keep the suite lean](path-lean-suite.md) or [make CI faster](path-faster-ci.md)
when the work is about the suite itself.

## Connect your agent

[Choose an agent workflow](agent-workflows.md) for the question you need to
answer. Use the [CLI](agent-cli.md) from the shell or
[connect through MCP](agent-mcp.md) when your client uses it. The CLI ships the
`variance-authority` and `variance-testing` skills to guide an investigation
and the next test run.

## Understand how the evidence fits together

[First principles](first-principles.md) explains why understanding software
needs to keep pace with changing it. [The reasoning loop](reasoning.md) helps
you choose the smallest reading that can support a decision. [The evidence
field](evidence-field.md) maps what a run can record and which questions reuse
it. [The information model](information.md) describes the identities that let
you connect results across tools. For exact inputs and outputs, see the
[package map](architecture.md#packages).
