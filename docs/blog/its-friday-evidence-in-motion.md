# It's Friday #14: evidence in motion

A test-selection tool is only as trustworthy as the evidence behind its choices. In the week ending 28 December 2026, Variance development moved toward keeping that evidence useful as code changes between commits. A background index of the code, a faster selection path, and questions about retained source text all point in the same direction: the useful unit of work is no longer necessarily a commit.

*Archive edition: based on the reviews of 23 and 28 December 2026. “It's Friday” is a series following Variance development from the outside. This edition preserves the original review date.*

## The week in one picture

A handful of changes look like separate performance and maintenance work until they are placed on the same timeline:

```text
edit source → update source index → ask a question
     │
     └→ select tests → run tests → keep what the run observed
                                      │
                          edit again ←─┘
```

This is an interpretation of how the developments fit together, not a diagram of one implementation. The index helps describe the checkout; test records describe what happened in a run. Both are useful, and neither means the same thing as the other. The interesting engineering question is what happens when they describe different moments.

## The test run becomes a reference point

A developer can edit a file, run tests, and then edit the file again without committing either change. What should the next selection compare against? The interesting answer is the source the test actually ran, rather than only the last Git commit.

[PR #3180](https://github.com/Variance-Authority/variance-authority/pull/3180) extended the native selection path to use the saved text from a run over uncommitted edits. Its description says that some less common cases still use the Node implementation. This is a practical change for a tight edit-and-test loop, but its significance is broader: a record is useful only if its observations remain attached to the source that produced them.

Consider a small example. A test runs after a developer changes a function from version A to version B. Before any commit is made, the developer changes B to C and asks for another selection. Comparing C with A answers what changed since the commit; comparing C with B answers what changed since that test ran. Those are different questions. The second is the useful one for deciding what new work the latest edit requires.

The catch is that a partial run can leave different tests with different histories. One test may last have seen A, another B. Treating the whole suite as if it shared one convenient snapshot would erase that distinction. This is why saved source text is part of the correctness story, not merely a cache detail.

That also raises a storage question. Retained copies are needed while records still refer to them. [PR #3182](https://github.com/Variance-Authority/variance-authority/pull/3182) explored compressing those copies and clearing the ones no longer needed; it was closed without merging, so it is an example of work under consideration here, not a shipped guarantee.

## An index that keeps up with edits

An answer about source code can be precise and still describe yesterday's checkout. [PR #3177](https://github.com/Variance-Authority/variance-authority/pull/3177) introduced a daemon that watches for file changes and updates the [source index](../source-index.md). While it runs, a source question waits for the index to cover changes made before the question, up to a timeout.

The pull request reports unchanged-checkout questions taking 0.13–0.16 seconds on a Kibana checkout on macOS without Watchman. That is a measurement under those conditions, not a general latency promise. Its small-repository experiment also reports 60 random changes followed by questions without a stale answer; a finite experiment is useful evidence, not proof for every filesystem and workload.

## A useful answer before the first recording

Recorded execution is powerful because it says what actually ran. It is less helpful to a project that has not made a recording yet. Previously, the absence of a usable record could mean selecting the whole suite. [PR #3165](https://github.com/Variance-Authority/variance-authority/pull/3165) uses the import graph for test files the record does not cover, alongside recorded evidence where it exists.

```text
Test A has a record  →  did it run the changed code?
Test B has no record →  does it import the changed file?
                         ↓
               combine the selected work
```

The two answers have different meanings. Execution is an observation from a particular run; an import is a potential dependency. An import can connect code that was never executed, and a dynamic dependency may not appear as a straightforward import. The promising direction is a useful answer on day one that becomes more precise as observations arrive. The question worth watching is whether users can always see which kind of evidence led to an answer.

## Faster CI needs a division of responsibility

A pull request is checked against a changing main branch. If another change has already landed on main, should every open pull request rerun tests affected only by that other change? [PR #3145](https://github.com/Variance-Authority/variance-authority/pull/3145) separates a pull request's own tests from work attributed to main. The merge queue is where the combined result must still be checked.

That distinction can save duplicated work, but it also makes the boundary visible: the argument relies on the mainline and the merge queue doing their respective jobs. A green pull request is a statement about a particular candidate and its checks, not a universal claim about every future combination of changes.

## When a diagnosis can open a revert

Another development moves evidence from reporting towards action. [PR #3157](https://github.com/Variance-Authority/variance-authority/pull/3157) adds an action that can identify a merge associated with failed tests on main and open a pull request to revert it. A person still decides whether to merge that revert. The PR describes guards for cases such as an existing revert or a conflict, and says the step had not yet opened a real GitHub pull request at the time of its description. [PR #3159](https://github.com/Variance-Authority/variance-authority/pull/3159) connects the step to this repository's workflow.

This is a significant change in the role of a diagnosis. A suggestion can be read with skepticism; an automatically opened revert starts a delivery process. It therefore matters whether a failure is a regression, an infrastructure problem, or a test that fails intermittently, and whether the proposed revert is safe in the presence of later work. Those are questions to examine in the running system, not guarantees established by this review.

## A model is tested against the implementation

The 23 December checkpoint highlighted [PR #2977](https://github.com/Variance-Authority/variance-authority/pull/2977): a shared replay harness compares every answer a model case lists with the implementation's answer. Replays became tests selected alongside other unit and integration tests, while the model-checking job runs the model checker itself.

That is an appealing loop: a model describes a case, the implementation answers it, and a test compares the two. It also raises a question about independence. If a selection system chooses which tests exercise its own selection logic, which small set of safety checks should remain independent of that choice? The checkpoint raised that as a design question; it did not establish a final policy.

## A model starts with a promise

The formal-verification work has acquired a more human starting point. [PR #3123](https://github.com/Variance-Authority/variance-authority/pull/3123) asks for a model to start from promises in ordinary language; [PR #3126](https://github.com/Variance-Authority/variance-authority/pull/3126) connects models to those promises and the decisions behind them.

```text
A promise to a user → a model of decisions → cases → implementation checks
```

A model checker can find contradictions in a model. It cannot, by itself, establish that the model represents the promise people actually care about. Linking the two makes that gap reviewable. One possible direction is a development workflow where a written promise, the decisions derived from it and the cases exercised against code remain connected. That is a direction suggested by the work, not a claim that every contract is already covered.

## The small print of useful agent help

[PR #3174](https://github.com/Variance-Authority/variance-authority/pull/3174), open at the time of the review, proposes adding declaration and importer context to an agent's ordinary code search. The original search output remains available. The author also tested how often the current parser would recognize a search in repository transcripts: the PR describes the opportunity as rare and calls its analysis a replay, not an observed saving.

This is a useful counterweight to the excitement around agent integration. More context is not automatically useful context. The question is how often the note arrives at a decision where it saves a real next step, and whether its answer is current enough to trust.

## Other signals: visual evidence and provenance

Two visual-testing fixes show the same concern with identity in a different domain. [PR #3156](https://github.com/Variance-Authority/variance-authority/pull/3156) makes a WebKit page's baseline use WebKit; [PR #3150](https://github.com/Variance-Authority/variance-authority/pull/3150) addresses colour scheme and pixel density. A screenshot is not just an image of a subject: the environment that produced it can determine what a comparison means.

And [PR #3115](https://github.com/Variance-Authority/variance-authority/pull/3115) adds commit, pull-request and CI-run provenance to builds in [Tribunal](../../packages/tribunal/README.md), a self-hosted visual review app. That gives a reviewer a path from a result back to the work and run behind it. Taken together, these changes point towards a broader idea: the source of evidence is part of the answer, whether that evidence is a test record, a screenshot or a review build.

## What to watch

These changes meet at a boundary: a test record describes a particular source state, while the index describes the checkout as it changes. Partial runs, another edit, an undo, a branch switch, or a daemon restart can make the relationship harder to follow. The question is whether each answer can make clear which evidence it used and where that evidence no longer supports a conclusion.

The same question follows the evidence into CI, a proposed revert and a review build: which source and run justify the action or verdict? The development pulse this week is less about a single headline feature than about making fast answers dependable while the ground beneath them moves.
