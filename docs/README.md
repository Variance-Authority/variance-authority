# Start with the question in front of you

A reported symptom, a branch no test reached, or a retry that keeps slowing CI
can start a change. Find where the work belongs, check what it reaches, and
share what actually happened. Start at the decision you have now, including a
run you need to explain or a pull request ready to review.

## Follow the change cycle

| When | What you need to decide | Why this evidence helps | How to start |
| --- | --- | --- | --- |
| Choose what needs attention | Which behavior, case, or area should we investigate? | A report tells you what someone observed. Changes in Git describe recent work on the area. A retained series of runs can show which tests keep retrying and where recorded suite times rose or fell between commits. | Bring a reported symptom or read `git log -- <path>` for recent changes. [Inspect run history](view.md#what-each-tab-shows) from a share that keeps mainline records, or [inspect a gap in test coverage](path-lean-suite.md). |
| Scope the change with others | Where does the work belong, and is it likely to meet someone else's? | Declarations, imports, and installed packages show where the behavior lives. The file and lines you plan to change can also reveal overlapping worktrees or open pull requests. | [Orient a coding agent](path-agent-orientation.md) or [find the implementation yourself](orientation.md). [Check concurrent work](agent-questions.md#route-from-the-evidence) with a mainline ref. |
| Make and check the change | Which behavior needs a test, and which tests should run after the edit? | The [execution record](execution-record.md) names the cases that reached the code so you can read their assertions. The runner can use the record to focus the next run and add fresh evidence. | [Run the tests an edit needs](test-an-edit.md) with a [supported runner that records execution](supported-frameworks.md). |
| Explain what happened | Where did execution differ or stop, and what did someone see? | Recorded comparisons can show where passing and failing runs diverged. A watcher can report live work, including a manual interaction with an instrumented app. A capture can show what changed on screen. | [Diagnose a failed or hung test](path-test-failure.md), [watch an application you use by hand](vantage.md#watch-an-application-you-use-by-hand), [measure a live page](presentation.md), or [compare variants](variations.md). |
| Review and carry the result forward | What can we accept, and what should the next change be able to read? | The diff and CI record show what ran. A visual report puts rendered effects in front of a reviewer. An approved baseline or a published mainline record gives another change something to compare or select against. | [Review a pull request](path-code-review.md) or [review a visual change](path-visual-review.md). [Carry the execution record forward](record-lifecycle.md) for the next checkout. |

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
