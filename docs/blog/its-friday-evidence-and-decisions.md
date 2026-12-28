# It's Friday: evidence and decisions

A tool can choose which tests to run after an edit, but the choice is only as useful as the reasons behind it. During 14–21 December 2026, Variance development put those reasons under a closer examination: formal models described decisions, tests compared parts of the implementation with those models, and selection rules drew a sharper line around work that must run.

*Archive edition: based on the review of 14–21 December 2026. “It's Friday” follows Variance development from the outside. This edition preserves the original review date.*

## Models check what an answer can claim

A model describes a system in terms of states and allowed transitions. It can expose a case that an implementation's ordinary examples miss. The harder step is connecting the model to the actual program: a model can be internally consistent while the code follows a different rule.

[PR #2879](https://github.com/Variance-Authority/variance-authority/pull/2879) tackled an evidence-answer problem: an answer could avoid making unsupported claims yet omit the scope requested altogether. The change models a complete accounting of the requested scope, including explicit gaps, and replays a coverage-report refinement through the command line. The distinction matters to a reader of a test report: “nothing was observed” and “this part was not accounted for” are different answers.

## A budget can limit time without excluding edited tests

A local test loop often has a time budget. But if a test file has just been added or edited, letting it compete for that budget can leave the most direct feedback until later.

[PR #2864](https://github.com/Variance-Authority/variance-authority/pull/2864) changed the selection rule so test files added or edited by the change are admitted outside the ceiling. The remaining budget applies to other selected tests. This does not mean a finite budget proves every potentially affected test has run; it makes a specific promise about the test files changed by the work itself.

## A separate question: how work grows

There is another thread in the repository: finding work that grows disproportionately as an input gets larger. A slow run can have many causes; a growth pattern asks a different question from the time taken by one execution. The project has been exploring ways to find those patterns, including [growth analysis in PR #2695](https://github.com/Variance-Authority/variance-authority/pull/2695) and [work amplifiers in PR #2725](https://github.com/Variance-Authority/variance-authority/pull/2725).

Measurement has its own risk: the act of recording can change the workload. The [jsdom investigation in PR #2908](https://github.com/Variance-Authority/variance-authority/pull/2908) examined a case where observation itself affected growth. The general question is not simply how much overhead a recorder adds, but whether it changes the pattern being measured.

## The next question: can evidence survive the handoffs?

A test run produces observations. Selection, reporting, and later runs each use parts of them to make decisions. As those observations move between steps, the system needs to keep their scope and source clear: a record of one run must not quietly become evidence for a different one.

The theme of the week is a useful one to keep watching: not just how much Variance can observe, but what each observation permits it to conclude.
