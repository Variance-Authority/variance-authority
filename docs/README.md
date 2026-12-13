# Documentation

Use source, test runs, and browser observations to decide what to change and
check. Start with the documentation that meets your need.

## Tutorials

[Follow a function’s imports](tutorial-source.md) in a small project you create
for the lesson. You will find a call through a renamed import and see how a new
caller appears after you refresh the [source index](source-index.md). The lesson does not change
an existing project or require a test run or browser. [See all tutorials](tutorials.md).

## Follow one change through

The [checkout example](../examples/checkout-case) shows how a recorded test run
can inform a later edit. After you change the discount cap, `npm exec -- variance
covering --since HEAD` identifies four cases that ran the changed region in
the recorded version at `HEAD`. They are the first to inspect; the earlier run
alone cannot establish which other tests are safe to skip.

<a id="what-each-answer-needs"></a>
<a id="what-do-you-need-to-do"></a>
<a id="follow-a-task-through-to-a-result"></a>

## How-to guides

[Find a guide for your task](how-to.md). Start with a checkout to find code,
a recorded run to investigate test execution, a watcher to inspect a running
application, or a rendered state to compare an interface.

- [Choose tests for an edit](how-to-choose-tests.md) from a recorded run.
- [Find out why a test failed or hangs](path-test-failure.md).
- [Review a visual change](path-visual-review.md) with your existing harness.

<a id="start-from-the-tools-you-already-use"></a>

For setup, choose a [supported test runner](supported-frameworks.md) or an
[integration for your rendered UI](start.md).

<a id="give-your-coding-agent-the-same-evidence"></a>

## Reference

Look up [CLI commands and options](../packages/cli/README.md#commands), a
[question and its inputs](agent-questions.md), the
[workspace commands and their answers](agent-workspace-api.md), or a
[package API](../packages). To connect a client, see the
[MCP reference](agent-mcp.md). The [question lookup](how-to.md#find-a-question-or-command)
lists a first action and result for common tasks.

<a id="understand-the-model-when-you-need-it"></a>

## Explanation

[What a source, run or visual answer can support](evidence-field.md) explains
which evidence each reading supplies. [First principles](first-principles.md)
sets out why understanding matters when software changes, and
[tests](tests.md) explains what a passing test can and cannot establish.
