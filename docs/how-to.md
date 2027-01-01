# Find a guide for your task

Choose the task you need to do. Each guide names the evidence it needs and the
result it produces. Start with a checkout, a recorded test run, a running
application, or a rendered interface, depending on your task.

## Find code

- [Find where a change belongs](orientation.md) in a checkout, then inspect the
  declarations and imports that match your question.
- [Give a coding agent the same source questions](agent-workflows.md) through
  the installed CLI or MCP.
- [See which packages a file can use](tech-stack.md), or [inspect package layers](boundaries.md).
- [Use a package from your code](../packages) and look up its public API.
- [Compare a package’s public API before release](how-to-check-public-api.md) using a saved baseline.

## Choose or record tests

- [Record which tests ran each line](supported-frameworks.md#record-which-tests-ran-each-line)
  with the runner you already use, on a [JVM](jvm.md), with [pytest](python.md)
  or with [Cargo](rust.md) too.
- [Choose tests for an edit](how-to-choose-tests.md) from a recorded run.
- [Find which cases ran a line](test-level-coverage.md).
- [Split a suite across CI jobs](sharding.md) using recorded test times.
- [Keep a test suite lean](path-lean-suite.md) by inspecting what its tests use,
  or [investigate one test](distill.md).
- [Turn a reported bug into a regression test](own-fewer-tests.md#turn-a-reported-bug-into-a-regression-test)
  with a reproducible example.
- [List the regions a change leaves unguarded](cli-reference.md#commands)
  with `variance grow`, and check which breaks of a region a test notices with
  `variance proves`.
- [Run the old tests on the new code](janus.md) with `variance janus`, when a
  change edits a test together with the code it tests.

## Investigate a test run or running app

- [Find out why a test failed or hangs](path-test-failure.md) using a recorded
  run or a live watcher.
- [Find why a branch went red](cli-reference.md#culprit-why-a-run-on-a-branch-went-red)
  with `variance culprit`: a flake, the order of the tests, the environment, or
  the commit that broke them.
- [Try test selection before it skips anything](selection-safety.md#try-it-before-it-skips-anything)
  with `variance trial`: what it would have skipped on your pull requests, and
  each failure it would have missed.
- [Get a pull request that reverts the break](https://github.com/Variance-Authority/action#reverting-a-break)
  whenever a test job of your main branch fails: the token it needs, the step to
  add, and what to do with the pull request.
- [Watch an application by hand](vantage.md#watch-an-application-you-use-by-hand)
  while you reproduce a problem in the browser.
- [Read what one test ran](test-stories.md) from its recorded execution.
- [Find quadratic complexity](quadratic-complexity.md) in the tests you already
  have.

## Compare or approve an interface change

- [Review a visual change](path-visual-review.md) using a harness that puts
  your interface in the state you want to compare.
- [Catch a visual bug that only shows on a phone](mobile-visual-testing.md) by
  running one test on every device you support.
- [Compare two designs](a-b-testing.md#compare-the-two-arms-of-an-experiment)
  and check whether a variant changes what the capture shows.
- [Observe one UI state](start.md), then choose the integration for your
  existing harness.
- [Approve a capture you already reviewed](start.md#run-the-first-review-loop),
  or [review a Playwright capture](start-playwright.md#review-accept-and-prove-the-rerun).
- [Explain what changed on screen](explain-variance.md) from a completed report,
  or [inspect visual hierarchy](presentation.md).

## Share evidence or check a release

- [Review a pull request](path-code-review.md) against the test evidence for its
  changed code, or [check an edit against intent](reasoning.md#start-from-the-decision-not-the-tool).
- [Choose how each checkout gets its record](record-lifecycle.md) for a local
  or CI workflow.
- [Merge many changes a day](path-many-merges.md): which tests run on the pull
  request, in the merge queue and on main, and what reverts a break.
- [Have an agent make CI faster](agent-faster-ci.md): a prompt that has it
  measure the wait, report the causes and stop for your choice.
- [Reuse a suite record in a fresh checkout](path-faster-ci.md#reuse-a-suite-record-from-a-fresh-checkout)
  when the mainline has published one.
- [Share evidence](sharing.md) across the systems that need to read it.
- [Explain how a spacing token changed across approvals](history.md#how-far-a-token-has-drifted)
  using a saved run report.
- [Choose a visual review setup](flows.md) for local review, CI, or a review
  service you deploy.

## Find a question or command

Look up [questions and the evidence each needs](agent-questions.md), or find
[CLI commands and options](cli-reference.md#commands).
