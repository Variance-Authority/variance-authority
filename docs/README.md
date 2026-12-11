# Start with the question in front of you

Find [a guide for your question](#what-do-you-need-to-do) or
[a path through a task](#follow-a-task-through-to-a-result). Each names the
evidence it needs and the result it can establish. Start with one useful answer
and follow it as the investigation develops.

**Variance Authority** is a collection of tools for understanding software as
you change it. Explore source before an edit, inspect an execution, and check
its effects on the interface. Choose the tools your question needs, using the
source, recorded work or live state you already have.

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

## What do you need to do?

<div class="doc-link-grid doc-link-grid--capabilities">
<a class="doc-link-card doc-link-card--compact" href="orientation.md">
<span>Orientation</span>
<strong>Find where to start</strong>
<p>Choose exact text search, indexed source relations, or observed subject search from the evidence you already have.</p>
<em>Orient before you change code →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="tech-stack.md">
<span>Tech stack</span>
<strong>Use the packages you installed</strong>
<p>See which packages a file can already import, find one by the job it does, and read its signature and shipped agent skills at the installed version.</p>
<em>Ask the tech stack →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="boundaries.md">
<span>Structure</span>
<strong>See what your imports build</strong>
<p>Number every package by the layers beneath it, see in a pull request which packages changed layer, and check imports against rules you write.</p>
<em>Read the layers →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="agent-interrogate.md">
<span>Live test</span>
<strong>Find out why this test is stuck</strong>
<p>Stop a Playwright test at a line you chose and inspect the page and announced work while that exact test is still running.</p>
<em>Interrogate the test →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="test-an-edit.md">
<span>Selection</span>
<strong>Run the tests this edit affects</strong>
<p>Set one variable and the test run you already call leaves out every test file that never executed the code you changed.</p>
<em>Focus the next run →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="record-lifecycle.md">
<span>Selection</span>
<strong>Where each checkout's record comes from</strong>
<p>See how old the record each laptop, pull request and shard selects from is, what that costs, and which transport keeps it recent: none, your CI cache, or a share.</p>
<em>Choose how the record travels →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="sharding.md">
<span>Sharding</span>
<strong>Split the suite across CI jobs</strong>
<p>Give each shard of a test run its files by the time they took last run, so the shards finish together, and start only as many as are worth their setup.</p>
<em>Split the suite →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="test-level-coverage.md">
<span>Coverage</span>
<strong>Know which test covers this line</strong>
<p>Keep the relation a coverage percentage is folded from: for each named test case, the regions of your source it ran.</p>
<em>Record test-level coverage →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="case-preconditions.md">
<span>Coverage</span>
<strong>Know which state each covering test ran under</strong>
<p>Record a flag, a mocked response or a fixture on each test, then keep only the tests that ran a line with sale prices mocked or the flag on.</p>
<em>Record the state each test ran under →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="distill.md">
<span>Test reduction</span>
<strong>Make one test smaller</strong>
<p>Find loaded modules and rendered components the test did not use, try one substitution, and confirm it with the same test.</p>
<em>Distil a test →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="presentation.md">
<span>Interface</span>
<strong>Measure what a UI edit changed</strong>
<p>Inspect grouping, spacing, alignment, emphasis, and repetition on the live page before and after an edit.</p>
<em>Inspect presentation →</em>
</a>
<a class="doc-link-card doc-link-card--compact" href="explain-variance.md">
<span>Change investigation</span>
<strong>Explain a visible change</strong>
<p>Keep text, accessibility, layout, styles, and pixels separate, then trace the changed region to its component and source.</p>
<em>Explain the variance →</em>
</a>
</div>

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

Each path needs different evidence:

- **For rendered comparison, keep the harness that already puts the app in
  that state:** [Playwright](start-playwright.md),
  [Storybook](start-storybook.md), [application routes](start-routes.md), [Jest
  or Vitest](start-unit.md), [Vitest browser mode](start-vitest-browser.md),
  [Rstest](start-rstest.md), or [a custom collector](start-custom.md). [Observe
  one state](start.md) takes a single UI state through capture, review, and
  explicit acceptance before you decide how much of the suite belongs in the
  workflow. [What visual review costs](visual-review-cost.md) argues why
  that suite is cheaper to run and less work to keep here than as screenshots.
- Source discovery needs only a readable TypeScript checkout.
- Test selection and reduction need an [execution record](execution-record.md), which a
  [Vitest](vitest.md), [Jest](jest.md), [Rstest](rstest.md), [Playwright](playwright.md),
  [Storybook](storybook.md), [`node:test`](node-test.md), [JVM](jvm.md),
  [Cargo](rust.md) or [pytest](python.md) suite writes.
- A [trace](trace.md) of a run needs a Playwright run recorded, and opens in any
  OpenTelemetry viewer.
- Live investigation needs a watcher running before the suite starts.

Each guide states the evidence it can read and leaves an unavailable reading
absent instead of turning it into a result.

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
