# It's Friday #14: evidence in motion

A test-selection tool is only as trustworthy as the evidence behind its choices. In the week ending 28 December 2026, Variance development moved toward keeping that evidence useful as code changes between commits. A background index of the code, a faster selection path, and a change in how local evidence is recorded all point in the same direction: the useful unit of work is no longer necessarily a commit.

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

## From saved texts to local evidence

A developer can edit a file, run tests, and edit it again without making a commit. The next selection needs to account for both the committed baseline and the last local run. A passing test is useful evidence only for the inputs and reasons it actually covers.

The existing approach made the local run a reference point by keeping source text. [PR #3180](https://github.com/Variance-Authority/variance-authority/pull/3180) extended the native selection path to compare a file with the saved text from an uncommitted run. The PR reports that this avoided starting Node for that path; some less common cases still used Node. It was an optimization of the mechanism in place at the time.

Then the cost of keeping those texts came into focus. A single record held runs over commits and edits together. An uncommitted run could replace a committed reading with rows that referred to a text Git did not have, so the cache needed a copy of that text to interpret the rows. Copies accumulated and could outlive the edit. [PR #3182](https://github.com/Variance-Authority/variance-authority/pull/3182) proposed compressing the copies and clearing ones no longer referenced. It was closed without merging.

[PR #3184](https://github.com/Variance-Authority/variance-authority/pull/3184), merged on 28 December, took a different direction: **keep committed and local evidence apart, and stop storing source texts**. The commit record holds runs shown to match the commit's inputs; Git supplies the committed text for comparison. A separate local record holds the latest local run for each test file using digests, not source copies.

```text
committed run → commit record → compare the checkout with Git
                                      ↓
                              tests initially selected
                                      ↓
local run → local record → keep or remove a test only as its evidence permits
```

The diagram shows the decision at a high level. A failed or incomplete local run adds work. A local pass can remove a selected test only while what that pass depended on remains unchanged and the pass addresses the reason the test was selected. If a needed uncommitted input was not measured, the safe answer can be to run the test again. `variance covering` reports that it does not know when the text a line ran in is no longer available.

Consider a test run over edit B, followed by edit C. The earlier approach kept B's text for a later comparison. The new one starts with the committed comparison and asks whether the local pass over B still applies to the relevant parts of C. It preserves the distinction between what ran at the commit and what ran locally without requiring a copy of B. This can cost an extra run where the evidence cannot establish a safe skip; [the PR](https://github.com/Variance-Authority/variance-authority/pull/3184) names those limits.

The interesting turn is the change in the question. Compressing retained text would have made the store smaller. Separating the two kinds of record removes the need for that store in this design, while making the boundary between committed observations and local passes explicit. The tradeoff is equally important: once an old uncommitted text is gone, a reader cannot always recover the precise line-level answer it might have given.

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
