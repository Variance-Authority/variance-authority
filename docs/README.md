# Start with the question in front of you

Find the guide for the decision in front of you. You can start in a checkout,
in a running test, at a pull request, or with results you want to keep. Each
guide says what evidence it needs and what you can do with the answer.

## Find the guide for your task

| When | What you need to decide | Why this evidence helps | How to start |
| --- | --- | --- | --- |
| Before a change | Where should the work go? | Source declarations, imports, and installed packages show where the behavior lives and what the file can use. | [Orient a coding agent](path-agent-orientation.md) or [find the implementation yourself](orientation.md). |
| While editing | Which tests should I read or run? | The [execution record](execution-record.md) connects test cases to the code they ran. Those cases give you a place to look for assertions. | [Run the tests an edit needs](test-an-edit.md). |
| When a test fails or hangs | Where did execution differ or stop? | A recorded comparison can show where passing and failing runs diverged. A watcher can report what unfinished work has announced. | [Diagnose a failed or hung test](path-test-failure.md). |
| When inspecting an interaction or interface | What did the application do or show? | Instrumented interactions can report the code that ran. A live page can show presentation relationships, and declared variants can be compared under different flags or viewports. | [Watch an application you use by hand](vantage.md#watch-an-application-you-use-by-hand), [measure a live page](presentation.md), or [compare variants](variations.md). |
| At review | What did this change affect, and what needs attention? | A test record puts executed and uncovered regions beside the diff. A visual report explains observed changes to captured UI states. | [Review a pull request](path-code-review.md) or [review a visual change](path-visual-review.md). |
| Between changes | What should we keep, shorten, or investigate again? | Recorded test runs supply coverage, timings, and work to reuse. Retained visual observations show recurring instability and cumulative drift. | [Keep the suite lean](path-lean-suite.md), [make CI faster](path-faster-ci.md), or [consult visual history](history.md). |

Choose the producer your question needs. An indexed checkout can answer source
questions before a run. [Supported runners](supported-frameworks.md) write the
execution record. [Visual integrations](start.md) capture a state your harness
already reaches. Each guide explains when the evidence is available.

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
