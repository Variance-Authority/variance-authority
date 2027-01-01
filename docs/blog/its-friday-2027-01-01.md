# It's Friday #15: Before the decision

A tool earns trust when it makes the basis of its decisions visible. In the last days of December, Variance made test selection possible to trial without skipping tests, connected visual differences to more of the components that produced them, and tightened the link between an approval, its baseline and the commit it applies to.

*This edition follows development from 29 to 31 December 2026, after [#14](its-friday-2026-12-28.md). Pull-request status and observations are as of 1 January 2027, 00:00 UTC.*

## Run everything; measure what selection would have skipped

Suppose a team's test suite takes twenty minutes. A selector offers to run only the tests relevant to a change. The obvious question is not how many minutes it might save. It is: **what would it have missed?**

That question is awkward to answer by turning the selector on. Once a test is skipped, its result is precisely the thing the team does not have. [PR #3270](https://github.com/Variance-Authority/variance-authority/pull/3270) approaches the problem by separating the proposal from the decision:

```text
past test record + this change
              ↓
   tests selection would choose ───────┐
                                       ├─ compare later
   run the complete test command ──────┘
              ↓
       actual test outcomes
```

The trial records what selection would have chosen, then runs the test command with selection off. A later report reads trial results from pull requests and identifies failed test files that selection would have skipped. The actual full run still decides the check. The report does not switch selection on for the team.

This is a different kind of adoption path from asking for trust on day one. It lets a team compare a proposed saving with failures on its own changes. It also preserves an uncomfortable but useful possibility: the trial may reveal a miss. That is information about the selector, not a reason to hide the full run's failure.

### What a clean trial does—and does not—say

A period with no observed misses does not prove the future miss rate is zero. The report in #3270 includes a 95% upper confidence bound rather than printing a bare zero. The bound depends on the observations available; a small or unrepresentative sample leaves more uncertainty than a long sequence of relevant changes.

The PR also distinguishes an unfinished test from a failure. If a run stops early and a file that selection would have skipped never finishes, the trial cannot say that file passed or failed. Such an outcome is reported as unknown and excluded from the rate. Likewise, settings that make the real run narrower than the trial's file-level comparison are warned about and left out of the calculation.

There are collection limits too. The PR says the trial needs the whole suite in one job: shards or multiple jobs using the same suite name can upload under the same artifact name, leaving only one run in the report. A row that fails to upload is also absent without the report naming it as missing; the upload error appears in that run. A trial of real pull-request history had not been reported in the PR.

This is the part worth watching as much as the rate itself: which runs are counted, which fall back to the full suite, and which cannot be judged or never reach the report. A persuasive dashboard is not a substitute for a denominator that means what its label says. The PR establishes a way to collect and report that evidence; it does not establish a particular adoption result.

## A branch has its own change

A trial can only evaluate the selector's answer to the change it was actually asked about. That becomes less obvious with stacked pull requests: a second branch is based on a first, and a third on the second. A test reached by the first branch is not automatically reached by the third branch's own edit.

[PR #3275](https://github.com/Variance-Authority/variance-authority/pull/3275) gives a concrete example. Three levels change different files; the old selection named tests for the grandparent, parent and current change. The revised comparison starts the current branch's change at the merge base with its actual base branch, while the [execution record](../execution-record.md) still comes from main. Work reached only by lower branches is named as belonging to the base branch.

```text
main ── change A ── change B ── change C
         base work    base work   this PR's own work
```

The labels are a way to read the example, not three independent guarantees. If there is no shared commit with the base branch, the PR describes running what the whole stack concerns and naming the missing fetch. Failed or incomplete tests remain work to run. A narrow answer is useful only if the system can explain which work it has assigned elsewhere and which evidence remains uncertain.

The change also shows why the question “what changed?” has an owner. The pull request's base identifies the boundary of its own change; the mainline record describes earlier execution. Substituting one for the other can make a selection look safer by running too much, or more efficient by attributing work to the wrong place. #3275 is one attempt to keep those responsibilities distinct.

There are limits to that division. The PR identifies two failures selection can miss until the next mainline record: a lower commit changes a value that directs a test into code edited higher in the stack, or a lower commit adds a call on an object whose method is edited higher up in a file the caller does not import. It also says a base branch with direct commits but no pull request or run of its own has no check for those commits until it gets one. Assigning work to the base is only useful if the base actually runs it.

## A visual difference finds a component

The same demand for an explanation appears in visual review. A screenshot can show that a region moved or changed colour. It does not, by itself, identify the component that produced the changed content. That matters when one component changes and pushes several neighbours down the page: the neighbours moved, but they are not necessarily the cause.

[PR #3369](https://github.com/Variance-Authority/variance-authority/pull/3369) adds a Vue 3 reader for pages captured by URL. It associates nodes with components and their enclosing components; development pages can include the `.vue` file. Teleported content is associated with the component that opened it, and a still-pending `Suspense` causes the subject to be refused rather than captured at whichever moment the machine happened to reach. The PR says production pages use the names that survive the build and make no source-file claim.

[PR #3370](https://github.com/Variance-Authority/variance-authority/pull/3370) adds an Angular reader, with examples from Angular 20 through 22. Its development-build examples connect text to components and source lines, include overlays, and wait for loading `@defer` blocks. The PR's default production-build examples retain the page's text but have no component names, with a warning about the missing names.

```text
changed pixels ──────────┐
                         ├→ component attribution → source, when available
captured page structure ─┘
```

That is a sketch of the questions, not a promise that pixels alone prove a cause. Component attribution is evidence from the captured page and framework; its completeness depends on what the build exposes. A production build that removes names is not an unnamed development build in disguise. Saying what remains unknown makes the explanation useful rather than merely confident.

There is an interesting product direction here. A visual review can connect what a person sees to a component and then to the code that may explain it. Extending that connection across frameworks makes the same review question available to more teams, but it also increases the importance of framework-specific limits: loading boundaries, overlays, build settings and pages that contain more than one framework all affect what can be attributed.

## An approval belongs to a commit and a baseline

Finding a difference is only half of a visual workflow. Someone must also decide whether the new image becomes the reference for later comparisons. That approval has to apply to the image and source the reviewer actually saw.

[PR #3303](https://github.com/Variance-Authority/variance-authority/pull/3303) extends the pull-request tick workflow to baselines kept in Git. When configured, a tick can commit accepted images to the pull-request branch. The PR describes refusing acceptance when the branch has moved beyond the commit that was ticked; the tick remains off by default and requires the relevant workflow and push credentials.

That guard changes the meaning of a small interface element. A tick is not simply “accept whatever image exists when the job eventually runs.” It is approval of a particular reviewed candidate. If a newer commit has appeared, the candidate should be reviewed again rather than silently inheriting an earlier decision.

There is a second boundary: what if the baseline has disappeared? [PR #3403](https://github.com/Variance-Authority/variance-authority/pull/3403) fixes a container-job case where a lost cache could lead to no comparison and a passing warning. The fix distinguishes removed baselines from a project that has never had them, with two remaining warning cases: an older Git version, or a checkout placed in a subdirectory of the job workspace. “Nothing changed” and “nothing was compared” are different outcomes; a reviewer should not have to infer which one a green check meant.

## A smaller detail with a larger consequence

This week also revisited the cost of loading code. [PR #3389](https://github.com/Variance-Authority/variance-authority/pull/3389) lists static imports used only at a module's top level and estimates the code each import brings into the recorded run. An import used to construct a route table or wrap a component at load time cannot simply become lazy while that top-level use remains.

The result is a lead for an engineer, not an instruction to defer every listed import. Module initialization can have effects, and changing when an import runs can change behaviour. The useful connection to the trial is methodological: both expose a proposed change to the work a system performs before treating a smaller run as an uncomplicated win.

## How much evidence is enough to skip a test?

The week's strongest theme is not that automation should make more decisions. It is that the decision should have an inspectable boundary. The trial separates a proposed test selection from a full run; the stacked-branch work identifies whose change is under consideration; visual attribution names its source only where the captured build provides one; approval stays tied to the candidate a person reviewed.

The next question is empirical. On a team's real pull requests, how often does a trial produce a useful narrowing, how often does it fall back, and what does it leave unknown? A sustained trial can improve confidence, but it cannot erase the difference between observed history and future changes. The interesting result will be the evidence a team can inspect when it decides what to trust.
