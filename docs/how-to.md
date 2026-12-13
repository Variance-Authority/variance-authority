# Find a guide for your task

Choose the task you need to do. Each guide names the evidence it needs and the
result it produces. Start with a checkout, a recorded test run, a running
application, or a rendered interface, depending on your task.

## Find code

- [Find where a change belongs](orientation.md) in a checkout, then inspect the
  declarations and imports that match your question.
- [Give a coding agent the same source questions](agent-workflows.md) through
  the installed CLI or MCP.
- [Use a package from your code](../packages) and look up its public API.
- [Compare a package’s public API before release](how-to-check-public-api.md) using a saved baseline.

## Choose or record tests

- [Record which tests ran each line](supported-frameworks.md#record-which-tests-ran-each-line)
  with the runner you already use.
- [Choose tests for an edit](how-to-choose-tests.md) from a recorded run.
- [Split a suite across CI jobs](sharding.md) using recorded test times.
- [Keep a test suite lean](path-lean-suite.md) by inspecting what its tests use.
- [Turn a reported bug into a regression test](own-fewer-tests.md#turn-a-reported-bug-into-a-regression-test)
  with a reproducible example.

## Investigate a test run or running app

- [Find out why a test failed or hangs](path-test-failure.md) using a recorded
  run or a live watcher.
- [Watch an application by hand](vantage.md#watch-an-application-you-use-by-hand)
  while you reproduce a problem in the browser.
- [Read what one test ran](test-stories.md) from its recorded execution.

## Compare or approve an interface change

- [Review a visual change](path-visual-review.md) using a harness that puts
  your interface in the state you want to compare.
- [Compare two designs](a-b-testing.md#compare-the-two-arms-of-an-experiment)
  and check whether a variant changes what the capture shows.
- [Observe one UI state](start.md), then choose the integration for your
  existing harness.
- [Approve a capture you already reviewed](start.md#run-the-first-review-loop),
  or [review a Playwright capture](start-playwright.md#review-accept-and-prove-the-rerun).
- [Explain what changed on screen](explain-variance.md) from a completed report.

## Share evidence or check a release

- [Review a pull request](path-code-review.md) against the test evidence for its
  changed code.
- [Choose how each checkout gets its record](record-lifecycle.md) for a local
  or CI workflow.
- [Reuse a suite record in a fresh checkout](path-faster-ci.md#reuse-a-suite-record-from-a-fresh-checkout)
  when the mainline has published one.
- [Share evidence](sharing.md) across the systems that need to read it.
- [Explain how a spacing token changed across approvals](history.md#how-far-a-token-has-drifted)
  using a saved run report.
- [Choose a visual review setup](flows.md) for local review, CI, or a review
  service you deploy.

## Find a question or command

Use this lookup when you know the question or command. The first action is run
from the project where you installed the CLI with `npm install --save-dev
@variance-authority/cli`.

| Question | Needs | First action | Result | Then |
| --- | --- | --- | --- | --- |
| [Where is this implemented?](orientation.md) | Checkout | `npm exec -- variance index`, then `npm exec -- variance ask search --query <words> --from <folder>` | The declarations that match, ranked inside the folder's import neighbourhood | [Read a declaration and its uses](agent-workspace-api.md) |
| [Which packages can this file use?](tech-stack.md) | Checkout | `npm exec -- variance index`, then `npm exec -- variance ask stack --from <file>` | The packages its manifest declares, imported or not, at their installed versions | [Read the layers they build](boundaries.md) |
| [How do my packages layer?](boundaries.md) | Checkout | `npm exec -- variance layers` | Every package numbered by the packages beneath it | [Check imports against rules](boundaries.md) |
| [Which tests should I run for this edit?](test-an-edit.md) | Recorded run | `VARIANCE_AUTHORITY_SINCE=` before the run you already call, such as `npx jest` or `npx playwright test` | The run leaves out test files that never executed the changed code; missing evidence runs the test | [Choose how the record reaches each checkout](record-lifecycle.md) |
| [Which test covers this line?](test-level-coverage.md) | Recorded run | `npm exec -- variance covering --file <path> --line <n>` | Each named case that ran the line, nearest first | [See the state each one ran under](case-preconditions.md) |
| [Why did this test fail?](test-stories.md#compare-readings-of-one-test) | Recorded run | `npm exec -- variance story --name '<test>' --compare outcome` | Where passing and failing runs of the test took different paths, and what could not be compared | [Follow a failure through](path-test-failure.md) |
| [Why is this test stuck?](agent-interrogate.md) | Live watcher | `npm exec -- variance watch`, then start the suite with `VARIANCE_AUTHORITY_VANTAGE` set to the address it prints | The unfinished work and announcements of the running test | [Watch an application by hand](vantage.md#watch-an-application-you-use-by-hand) |
| [Can I make this test smaller?](distill.md) | Recorded run | `npm exec -- variance distill --file <test> --test '<name>'` | What the test loaded and rendered without using | [Keep the suite lean](path-lean-suite.md) |
| [Can I split the suite evenly?](sharding.md) | Recorded run, and the runner's config wrapped by `withTestSelection` | `--shard 3/4` on the run you already call, such as `npx jest --shard 3/4` | Each shard's files chosen by their recorded times, so shards finish together | [Make CI faster](path-faster-ci.md) |
| [What gives this UI its visual hierarchy?](presentation.md) | Rendered UI state | `comparePresentation` in a Playwright test | Grouping, spacing, alignment and emphasis, before and after an edit | [Explain a visible change](explain-variance.md) |
| [What changed on screen, and why?](explain-variance.md) | Rendered UI state, and the report its run wrote | `npm exec -- variance ask changes --component <name>` | The changed region traced to its component and source | [Review a visual change](path-visual-review.md) |
| [Did the change deliver what we intended?](reasoning.md) | The intent declared before the edit, and a run | Pick the reading for the decision in [the reasoning loop](reasoning.md#start-from-the-decision-not-the-tool) | What landed, what was not delivered, and what changed outside the declared scope | [Review a pull request](path-code-review.md) |
