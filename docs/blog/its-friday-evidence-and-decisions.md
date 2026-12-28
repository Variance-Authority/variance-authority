# It's Friday #13: evidence and decisions

A tool can choose which tests to run after an edit, but the choice is only as useful as the reasons behind it. During 14–21 December 2026, Variance development put those reasons under a closer examination: formal models described decisions, tests compared parts of the implementation with those models, and selection rules drew a sharper line around work that must run.

*Archive edition: based on the reviews of 16 and 21 December 2026, with a look back at 12–13 December. “It's Friday” follows Variance development from the outside. This edition preserves the original review date.*

## A picture of the emerging system

One way to read the week's work is as a chain of increasingly consequential answers:

```text
source and test runs
        ↓
recorded observations and their scope
        ↓
selection, reporting and review
        ↓
decisions about what to run or trust
```

This is an analytical sketch, not a published architecture diagram. Each step depends on the one above it without becoming the same thing. A test that did not run a region is different from a test for which there is no usable recording. A selection decision is different from proof that every selected test finished. Confusing either pair can produce a reassuring answer that the underlying evidence does not support.

## A lead-in: making more codebases legible

In the weekend before this review, source understanding was also being extended for Java. [PR #2449](https://github.com/Variance-Authority/variance-authority/pull/2449) added the lines in a Java consumer that use an imported type, and [PR #2435](https://github.com/Variance-Authority/variance-authority/pull/2435) treated Maven modules as packages on the code map. Those are small but consequential distinctions: a search for a spelling is not the same as identifying which imported declaration a use belongs to.

The midweek review also followed `grow` and `proves` as they moved towards questions about what tests should cover and what those tests can demonstrate. This fits the same theme as the model work below: a confident answer needs a clear account of the observation behind it.

## Models check what an answer can claim

A model describes a system in terms of states and allowed transitions. It can expose a case that an implementation's ordinary examples miss. The harder step is connecting the model to the actual program: a model can be internally consistent while the code follows a different rule.

[PR #2879](https://github.com/Variance-Authority/variance-authority/pull/2879) tackled an evidence-answer problem: an answer could avoid making unsupported claims yet omit the scope requested altogether. The change models a complete accounting of the requested scope, including explicit gaps, and replays a coverage-report refinement through the command line. The distinction matters to a reader of a test report: “nothing was observed” and “this part was not accounted for” are different answers.

The distinction becomes concrete when a requested report contains three regions: one a test visited, one that was measured and not visited, and one whose old observation predates an edit. They should not all collapse into “covered” or “not covered.” The [refinement in #2879](https://github.com/Variance-Authority/variance-authority/pull/2879) tests this boundary against the real command-line report. It is a small example of a larger concern: an answer should account for the question it was asked, including places where it cannot conclude enough.

## A budget can limit time without excluding edited tests

A local test loop often has a time budget. But if a test file has just been added or edited, letting it compete for that budget can leave the most direct feedback until later.

[PR #2864](https://github.com/Variance-Authority/variance-authority/pull/2864) changed the selection rule so test files added or edited by the change are admitted outside the ceiling. The remaining budget applies to other selected tests. This does not mean a finite budget proves every potentially affected test has run; it makes a specific promise about the test files changed by the work itself.

The queue introduces another handoff. A planner can choose and price work, but the shards that execute it must receive the same decision. [PR #2871](https://github.com/Variance-Authority/variance-authority/pull/2871) gives shards the planner's selection, while [PR #2873](https://github.com/Variance-Authority/variance-authority/pull/2873) binds the final selection to its checkout and suite. The important distinction is between work required, work selected and work actually executed. Those sets may overlap, but they are not interchangeable just because the run finished green.

## A separate question: how work grows

There is another thread in the repository: finding work that grows disproportionately as an input gets larger. A slow run can have many causes; a growth pattern asks a different question from the time taken by one execution. The project has been exploring ways to find those patterns, including [growth analysis in PR #2695](https://github.com/Variance-Authority/variance-authority/pull/2695) and [work amplifiers in PR #2725](https://github.com/Variance-Authority/variance-authority/pull/2725).

Measurement has its own risk: the act of recording can change the workload. The [jsdom investigation in PR #2908](https://github.com/Variance-Authority/variance-authority/pull/2908) examined a case where observation itself affected growth. The general question is not simply how much overhead a recorder adds, but whether it changes the pattern being measured.

### When the observer changes the result

There is a particularly instructive example in [PR #2908](https://github.com/Variance-Authority/variance-authority/pull/2908). In a jsdom 26 experiment, reading live child lists during recording made later DOM insertions grow quadratically, even though the unrecorded workload grew linearly. The proposed fix for growth measurement turns off the page watch that those measurements do not need. The PR reports runs on one machine across several DOM implementations; the numbers are useful for understanding the mechanism, not a universal benchmark.

That suggests a more demanding question for performance tooling than “is recording overhead small?” A constant overhead may make a run slower without changing its shape. An observer that turns linear work into quadratic work can change the conclusion. If the tool is meant to find growth, the shape of the observed workload matters.

### A known miss is useful evidence too

A blind trial of React's placement scan produced another lesson. [PR #2902](https://github.com/Variance-Authority/variance-authority/pull/2902) records a known miss in the superlinear inventory: the detector did not identify the recursive placement scan in the trial, and the investigation separated recorder limits from attribution problems. Keeping a realistic miss visible makes the next improvement measurable. Simplifying the example until it passes would answer a different question.

## Seeing architecture, and testing a hypothetical change

The same week brought tools for looking at a codebase at a larger scale. [PR #2667](https://github.com/Variance-Authority/variance-authority/pull/2667) adds test-grade colouring to the map; [PR #2699](https://github.com/Variance-Authority/variance-authority/pull/2699) explores what happens to dependency layers if an import is removed.

The potential workflow is easy to imagine:

```text
observe a dependency → model a possible change → edit → verify what ran
```

The diagram is a proposal for how a reader might combine capabilities, not a claim that one command performs the entire workflow. A simulated graph change can show a structural consequence; it does not prove the edited program still behaves correctly. That proof needs its own evidence.

## The next question: can evidence survive the handoffs?

A test run produces observations. Selection, reporting, and later runs each use parts of them to make decisions. As those observations move between steps, the system needs to keep their scope and source clear: a record of one run must not quietly become evidence for a different one.

For example, can the exact selection a planner priced be identified at every shard and reconciled with the tests that actually finished? The theme of the week is a useful one to keep watching: not just how much Variance can observe, but what each observation permits it to conclude.
