# It's Friday: evidence in motion

A test-selection tool is only as trustworthy as the evidence behind its choices. In the week ending 28 December 2026, Variance development moved toward keeping that evidence useful as code changes between commits. A background index of the code, a faster selection path, and questions about retained source text all point in the same direction: the useful unit of work is no longer necessarily a commit.

*Archive edition: based on the review of 21–28 December 2026. “It's Friday” is a series following Variance development from the outside. This edition preserves the original review date.*

## The test run becomes a reference point

A developer can edit a file, run tests, and then edit the file again without committing either change. What should the next selection compare against? The interesting answer is the source the test actually ran, rather than only the last Git commit.

[PR #3180](https://github.com/Variance-Authority/variance-authority/pull/3180) extended the native selection path to use the saved text from a run over uncommitted edits. Its description says that some less common cases still use the Node implementation. This is a practical change for a tight edit-and-test loop, but its significance is broader: a record is useful only if its observations remain attached to the source that produced them.

That also raises a storage question. Retained copies are needed while records still refer to them. [PR #3182](https://github.com/Variance-Authority/variance-authority/pull/3182) explored compressing those copies and clearing the ones no longer needed; it was closed without merging, so it is an example of work under consideration here, not a shipped guarantee.

## An index that keeps up with edits

An answer about source code can be precise and still describe yesterday's checkout. [PR #3177](https://github.com/Variance-Authority/variance-authority/pull/3177) introduced a daemon that watches for file changes and updates the [source index](../source-index.md). While it runs, a source question waits for the index to cover changes made before the question, up to a timeout.

The pull request reports unchanged-checkout questions taking 0.13–0.16 seconds on a Kibana checkout on macOS without Watchman. That is a measurement under those conditions, not a general latency promise. Its small-repository experiment also reports 60 random changes followed by questions without a stale answer; a finite experiment is useful evidence, not proof for every filesystem and workload.

## What to watch

These changes meet at a boundary: a test record describes a particular source state, while the index describes the checkout as it changes. Partial runs, another edit, an undo, a branch switch, or a daemon restart can make the relationship harder to follow. The question is whether each answer can make clear which evidence it used and where that evidence no longer supports a conclusion.

The development pulse this week is less about a single headline feature than about making fast answers dependable while the ground beneath them moves.
