# Start with the question in front of you

Find [a guide for your question](#what-do-you-need-to-do) or
[a path through a task](#follow-a-task-through-to-a-result). Each route names
the evidence it needs, the first thing to run, and what the answer establishes.
Start anywhere; one answer often supplies the file, test or observation for the
next question. Every command below comes from
`npm install --save-dev @variance-authority/cli`; [choose an agent
workflow](agent-workflows.md) to connect it to your agent.

## What each answer needs

Decide what you can supply before you install anything. Each guide reads only
the evidence it names and reports an unavailable reading as absent rather than
as a result.

| You have | You can ask | Needs |
| --- | --- | --- |
| A fresh checkout | Where code lives, who imports it, what a file can import, how packages layer | `variance index` over a readable checkout. No browser, credentials or test run. |
| A recorded run | Which tests ran a line, which to run for an edit, how two runs differed, what a test can shed | One run of a [supported runner with recording on](supported-frameworks.md#record-which-tests-ran-each-line), which writes the [execution record](execution-record.md) |
| A live watcher | What a running test is waiting on, and its page while it is held | `variance watch` started before the suite, with the `VARIANCE_AUTHORITY_VANTAGE` address it prints in the suite's environment |
| A rendered UI state | How a page is laid out, what changed on screen, and which component and source line repainted it | The harness that already reaches that state, [connected to a collector](#start-from-the-tools-you-already-use) |

## What do you need to do?

| Question | Needs | First action | Result | Then |
| --- | --- | --- | --- | --- |
| [Where is this implemented?](orientation.md) | Checkout | `variance index`, then `variance ask search --query <words> --from <folder>` | The declarations that match, ranked inside the folder's import neighbourhood | [Read a declaration and its uses](agent-workspace-api.md) |
| [Which packages can this file use?](tech-stack.md) | Checkout | `variance index`, then `variance ask stack --from <file>` | The packages its manifest declares, imported or not, at their installed versions | [Read the layers they build](boundaries.md) |
| [How do my packages layer?](boundaries.md) | Checkout | `variance layers` | Every package numbered by the packages beneath it | [Check imports against rules](boundaries.md) |
| [Which tests should I run for this edit?](test-an-edit.md) | Recorded run | `VARIANCE_AUTHORITY_SINCE= npx vitest run` (or Jest, Playwright) | The run leaves out test files that never executed the changed code; missing evidence runs the test | [Choose how the record reaches each checkout](record-lifecycle.md) |
| [Which test covers this line?](test-level-coverage.md) | Recorded run | `variance covering --file <path> --line <n>` | Each named case that ran the line, nearest first | [See the state each one ran under](case-preconditions.md) |
| [Why did this test fail?](path-test-failure.md) | Recorded run | `variance story --name '<test>' --compare outcome` | Where passing and failing runs of the test took different paths, and what could not be compared | [Hold the test while it runs](agent-interrogate.md) |
| [Why is this test stuck?](agent-interrogate.md) | Live watcher | `variance watch`, then start the suite with `VARIANCE_AUTHORITY_VANTAGE` set to the address it prints | The unfinished work and announcements of the running test | [Watch an application by hand](vantage.md#watch-an-application-you-use-by-hand) |
| [Can I make this test smaller?](distill.md) | Recorded run | `variance distill --file <test> --test '<name>'` | What the test loaded and rendered without using | [Keep the suite lean](path-lean-suite.md) |
| [Can I split the suite evenly?](sharding.md) | Recorded run | `npx vitest run --shard 3/4` | Each shard's files chosen by their recorded times, so shards finish together | [Make CI faster](path-faster-ci.md) |
| [What gives this UI its visual hierarchy?](presentation.md) | Rendered UI state | `comparePresentation` in a Playwright test | Grouping, spacing, alignment and emphasis, before and after an edit | [Explain a visible change](explain-variance.md) |
| [What changed on screen, and why?](explain-variance.md) | Rendered UI state, and the report its run wrote | `variance ask changes --component <name>` | The changed region traced to its component and source | [Review a visual change](path-visual-review.md) |
| [Did the change deliver what we intended?](reasoning.md) | The intent declared before the edit, and a run | Pick the reading for the decision in [the reasoning loop](reasoning.md#start-from-the-decision-not-the-tool) | What landed, what was not delivered, and what changed outside the declared scope | [Review a pull request](path-code-review.md) |

## Follow a task through to a result

These guides connect the setup, observations and decisions for a task. Each
step links to the guide that owns it, so you can begin where your work stands.

<div class="doc-link-grid doc-link-grid--capabilities">
<a class="doc-link-card doc-link-card--compact" href="path-faster-ci.md">
<span>CI</span>
<strong>Make CI faster</strong>
<p>Split the suite by time, run the tests a change reached, let the next push run what it changed, and give the edit loop the same answer.</p>
<em>Shard, select, carry, loop →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="path-visual-review.md">
<span>Visual review</span>
<strong>Review a visual change</strong>
<p>Connect the harness you have, keep comparisons steady, read a change down to its line, explain the rest, and gate the build.</p>
<em>Connect, attribute, gate →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="path-code-review.md">
<span>Code review</span>
<strong>Review a pull request</strong>
<p>Put what the tests ran beside the diff: the cases under each changed function, the part none ran, what CI's run did, the layering, and what blocks the merge.</p>
<em>Hand over, read, gate →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="path-lean-suite.md">
<span>Test suite</span>
<strong>Keep a test suite lean</strong>
<p>See which tests cover each line and under what state, then delete, merge or shrink a test on evidence.</p>
<em>Record, compare, shrink →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="path-agent-orientation.md">
<span>Agents</span>
<strong>Orient a coding agent</strong>
<p>Give an agent a way to ask, where to start, what is installed, how the code is layered, and what a change did.</p>
<em>Ask, orient, review →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="path-test-failure.md">
<span>Debugging</span>
<strong>Find out why a test failed or hangs</strong>
<p>Read what the run kept, the order the test ran its code in, where it parted from a passing one, and stop it where it stands.</p>
<em>Read, compare, interrogate →</em>
</a>
</div>

## Follow one change through

The [checkout example](../examples/checkout-case) shows how evidence from
earlier work helps a later decision. A Vitest run records which cases ran
`applyDiscount`. When a later edit changes the discount cap,
`variance covering --since HEAD` reads that record from the diff's base: six
cases ran the function, and four ran the region the edit changes. Those four
are the first to inspect. The count does not prove that the other two are safe
to skip, because the record shows what ran before the edit, not what the edited
code will do.

The same thread runs through any change, and you can join it at any point:

1. **Find what is worth investigating:** a reported symptom, or
   [retries and recorded suite time](view.md#what-each-tab-shows) in a share
   that keeps mainline records.
2. **State the intended outcome:** people decide what should change and what
   must stay the same, in [authored tests](on-testing.md#tests-are-feedback-not-inventory)
   or a [visual claim](../packages/report/README.md#check-a-run-against-what-you-said-you-were-doing).
3. **Intervene and observe:** [find the implementation](orientation.md),
   [check concurrent work](agent-questions.md#route-from-the-evidence), and
   [run the tests the edit needs](test-an-edit.md).
4. **Account for the effects:** [investigate a failed or stalled test](path-test-failure.md)
   or [trace a visual change](explain-variance.md), including what the evidence
   did not observe.
5. **Decide:** the owner [reviews the pull request](path-code-review.md) or
   [the visual change](path-visual-review.md) and records the decision.
6. **Carry it forward:** [publish the execution record](record-lifecycle.md) or
   retain [visual history](history.md), with the conditions the next person
   needs to judge whether it still applies.

## Give your coding agent the same evidence

The agent does not need a special runner or editor. Variance exposes source and
observations through the shell and MCP; its skills take common investigations
through an edit and a check.

<div class="doc-link-grid doc-link-grid--capabilities">
<a class="doc-link-card doc-link-card--compact" href="agent-cli.md">
<span>CLI</span>
<strong>Ask from the shell</strong>
<p>Query the current workspace, a completed report, or a live watcher from the command line the agent already has.</p>
<em>Use the command line →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="agent-mcp.md">
<span>MCP</span>
<strong>Keep the investigation connected</strong>
<p>Expose the observations you supply as callable tools, including a test paused at an authored inspection point.</p>
<em>Connect an MCP client →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="agent-workflows.md">
<span>Agent workflows</span>
<strong>Take the work through a check</strong>
<p>Choose a guided workflow for source discovery, live investigation, UI review, test selection, or test reduction.</p>
<em>Choose an agent workflow →</em>
</a>
</div>

## Start from the tools you already use

**For rendered comparison, keep the harness that already puts the app in
that state:** [Playwright](start-playwright.md),
[Storybook](start-storybook.md), [application routes](start-routes.md), [Jest
or Vitest](start-unit.md), [Vitest browser mode](start-vitest-browser.md),
[Rstest](start-rstest.md), or [a custom collector](start-custom.md). [Observe
one state](start.md) takes a single UI state through capture, review, and
explicit acceptance before you decide how much of the suite belongs in the
workflow. [What visual review costs](visual-review-cost.md) argues why
that suite is cheaper to run and less work to keep here than as screenshots.

Test selection and reduction need an [execution record](execution-record.md),
which a [Vitest](vitest.md), [Jest](jest.md), [Rstest](rstest.md),
[Playwright](playwright.md), [Storybook](storybook.md), [`node:test`](node-test.md),
[JVM](jvm.md), [Cargo](rust.md) or [pytest](python.md) suite writes. A
[trace](trace.md) of a run needs a Playwright run recorded, and opens in any
OpenTelemetry viewer.

## Understand the model when you need it

[First principles](first-principles.md) argues why understanding must keep up
with our ability to change software, and what that asks of the tools we build.
[Tests preserve the paths we care about](tests.md) explains what a passing test
can and cannot establish. [See what changed](changed.md) explains why Variance
keeps the beginning, middle, and end of a change available. [The reasoning
loop](reasoning.md) shows how to choose the smallest reading that can answer a
question, and [the evidence field](evidence-field.md) maps the readings a run
can leave behind. [On testing](on-testing.md) connects those readings to test
cost, scope, selection and lifetime. [On dependencies](on-dependencies.md)
does the same for the import graph: why it has a direction, and why a layer
number is evidence and not a verdict. [Why Variance Authority does so many
things](adjacent-possible.md) explains why one project answers all of these
questions. [Extend what you already use](extend-what-you-use.md) explains how
each reading works beside the tools you already trust.

For exact package contracts, use the [package reference](../packages). For the
system boundaries and ownership model, use [architecture](architecture.md).
