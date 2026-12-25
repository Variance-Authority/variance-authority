# Validate and correct

Phases 6 and 7 of [`AGENTS.md`](../../AGENTS.md). Once the PR is open, other
parties answer: CI, CodeRabbit and Codex. A PR is handed over only
when every check except a running `site` is green, Alignment has passed the head,
is [reported as missing](#handing-over) or is [not waited for](#6-validate), every comment on the head
handed over has been read, and every finding is classified.

**`site` reports; it is not waited for.** It photographs variance-authority.dev,
takes the longest of any check, and a change it finds is a warning on a green
check rather than a red one: a docs page that renders differently is far more
often what the PR was for than a defect. Neither a watch nor a handover waits
for it. A red `site` is a run that did not happen, a subject it could not
observe, or an accept the comparison after it did not hold, and that is yours
like any other red check; one that goes red after you handed over reaches the
person, and the next cycle picks it up. Its docket is the person's to read, and
accepting what it found is their tick, in the box it carries.

## Labels

A PR's label says whether an agent is working on it. A cycle starts when you
open the PR, and again each time you pick it up after a failing check, a comment
or a merge conflict. When it starts, put `agent:debugging` on and take
`agent:done` off:

```bash
gh pr edit <n> --add-label agent:debugging --remove-label agent:done
```

When you [hand it over](#handing-over), one command swaps them, or says what is
in the way and exits 1. Never put `agent:done` on by hand:

```bash
yarn handover <n>
```

`agent:done` means what handing over means: every check except a running
`site` green, Alignment passed, reported as missing or not waited for, every comment on the head read, and every finding classified. A cycle that stops short of that,
because you are blocked on something outside the repository, takes
`agent:debugging` off and does not put `agent:done` on. A PR with neither label is one nobody is working on and nobody
has finished, and the report says why.

**A cycle ends in one of those two states, never with `agent:debugging` left on.**
Nothing wakes a session when its checks finish, so the
[`agent label`](../../.github/workflows/agent-label.yml) workflow takes
`agent:debugging` off once every check on the head but `site` has passed,
unless it went on after the last of them finished. It takes `agent:done` off a
head with a failed check. It puts nothing on: a PR
with neither label then reads as one nobody is working on, which is true of a
session that stopped. Handing over still needs the checks read, so
every cycle that is not stopping blocked, including one woken by a comment
with nothing to fix, ends by watching the checks until each but `site` has
finished, then reading them. Where a foreground `sleep` is refused, run the
watch in the background. It stops when `gh` fails, a PR with no checks
included, as `--watch` did; the `gh pr checks <n>` after it exits 8 while
`site` is still running, which is not a failure:

```bash
while done=$(gh pr checks <n> --json name,bucket --jq 'all(.[]; .name == "site" or .bucket != "pending")') && [ "$done" != true ]; do sleep 30; done
gh pr checks <n>
```

CodeRabbit's code review is an opportunity, never a blocker: its check passes
when it skipped a push or ran out of reviews, and neither is waited for.
[Alignment](#6-validate) is a gate, and is waited for unless every changed file is of a
kind named there. The watch above does not see a verdict that is still due, so it ending is not Alignment passing:
`yarn handover` refuses while one is due, and says when to run it again. It also
puts `agent:done` on once nothing is in its way, so before the comments and
findings are done, ask with `DRY_RUN=1 yarn handover <n>`, which changes no label.
A cycle you had to start by fixing something ends the same way, after
the push. A cycle that stops blocked does not wait for the checks: it takes the
label off and says why, and the next cycle watches them.

Before any step here and before reporting a PR's status, run `gh pr view <n>
--json state,mergedAt` right then: a state read earlier goes stale. If
`mergedAt` is set, stop, confirm `main` holds the commits with `git merge-base
--is-ancestor`, and put follow-up on a fresh branch.

A pushed PR that needs `origin/main` merges it and is never rebased: a rebase
needs a force push, which moves the head a reviewer read out of the branch. A
draft is never `agent:done`, because a draft is not handed over. `site` is not a
gate and no agent ticks the box that accepts its report, but what the site says
is still reviewed: the public pages are the project's face.

## 6. Validate

### Look around

**Every check but `site`, until each has finished**, with the watch above.

**CodeRabbit gives two answers, and one says nothing about the other.**

| | Code review | Alignment |
|---|---|---|
| What it is | comments on the code | a pre-verification gate on the change's shape, by CodeRabbit and not our `alignment` reviewer |
| When it happens | when CodeRabbit chooses: it skips for many reasons | on every head, whatever the code review did |
| Where it shows | the `CodeRabbit` check | the `alignment` check, once there is a verdict |
| When it is absent | skipped: name it and go on | not waited for where only Markdown, tests, fixtures and `tools/*.ts` change; otherwise due, until `DRY_RUN=1 yarn handover <n>` stops refusing; then missing, which is a fault to report and never a skip |

**Code review.** It reports as the `CodeRabbit` check, and the check says
whether it reviewed the push, not whether it said anything: a push it skipped
or was rate limited on still gets a summary comment carrying the pre-merge
checks `.coderabbit.yaml` declares, and the merge-risk note of any push it
reviewed. The Alignment verdict is a row among those checks. A skip, a rate limit
or a failed review is named in the report, by the check's own title, never
waited for. Everything it wrote — the summary comment, each
review's body with the comments outside the diff and the nitpicks, and each
inline comment — comes from one command, which posts nothing:

```bash
yarn review:coderabbit <n>
```

Read it whole. It prints each body as CodeRabbit wrote it, less the tips and
the autofix box it marks as its own. A review or an inline comment that judged
an older commit says which, and the summary names the commits it reviewed:
classify an older part against the head, and read again once the check
finishes. The merge-risk note and
every other finding the summary names are classified like a comment.

**Alignment.** CodeRabbit judges every diff against the Code rules. It edits the
verdict into its one summary comment, which notifies nobody, minutes after its
own check finished as skipped. Until then the comment still shows the last
push's table, so the first line of `yarn review:coderabbit <n>` says whether the
head has a verdict. The [`alignment`](../../.github/workflows/alignment.yml) workflow posts
it as the `alignment` check on the head. A red one, failed or inconclusive,
opens [a postmortem](#a-red-alignment-is-a-postmortem), not a fix.
The owner asked on 2026-12-25 that not every change wait for a verdict, so
`yarn handover` waits unless every changed file is Markdown, a `.test.`
file, in a fixture folder or `tools/*.ts`: the repository's checks and their
helpers, and the test suites' setup files and replay harness. `awaitsAlignment`
in `tools/agent-label.mjs` holds the line; a failed verdict on the head still
refuses, whatever changed.

**Codex.** The reviewers before the push and the agent that wrote the change
share a model family, and they share its blind spots. Codex reads the open PR
from another family, knowing nothing but the PR:

```bash
yarn review:codex <n>
```

It runs once per PR, in the first cycle on it that has `codex`, whoever opened the
PR. It prints the review and posts nothing, since the run holds no GitHub or git
credentials. The script owns what makes the run count: it hands the run the
PR itself — its head fetched from GitHub, its title and body, and one diff
per file from the fetched base and head — and splits the files among runs of
about 1,500 changed lines and 15 files each, since one run handed more reads a
few files and stops, and a run counts only when a command it ran read the diff of
one of its files; files the head or base marks `linguist-generated` are named, not
reviewed — in
directories holding nothing else, with an environment of its own and the Codex
login alone, and fails when the log names a checkout of this repository or no
file of the PR. A leaked
run is made once more. Reading `AGENTS.md` or `REVIEW.md` from the PR's own tree
is the repository, not a leak, and neither is a path the PR's own title, body
or diff quotes, which the script passes. The model and effort stay as
`tools/codex-review.mjs` sets them until a miss justifies more. A run that could
not happen, for a missing `codex`, an expired login, a spent quota or a second
refusal, is named in the report as not made, never waited for.

**What CI says the change does.** `check.yml` posts one comment, "Test
evidence", from `variance review --coverage`. Each mark in it is acted on as
[the review on the pull request](../../packages/cli/skills/variance-testing/SKILL.md#the-pull-requests-review-act-on-every-mark)
says: 🔴 code the change wrote gets a test or is deleted, and is never set
aside in the body, least of all because nothing reaches it. Its "What this
change might do" section names the cases that stood on the changed lines: read
them for behaviour the change moved and no test claims. A comment
describing code you did not touch, a base older than your branch point, or
tests you expected and it does not name, is a finding about the report. Merge
`origin/main` and let CI post again; if the comment is still wrong, it is a
defect in the report, and it gets its own change.

## 7. Correct

### Look around

The failing check's log, the same check on `main`'s latest run, and the code
each CodeRabbit comment and Codex finding names — read before you decide
anything.

**A red check is yours.** Read its log:

```bash
gh run view <run-id> --log-failed
```

Reconcile the checkout as [pre-verify](pre-verify.md) describes, reproduce the
failure locally, fix it on the branch, have it reviewed as below, push, and
validate again.

A failure is not called flaky, pre-existing or unrelated on sight. That is a
claim, and it needs the same failure on `main` to stand: `main`'s latest run of
that check failing the same way or, when that run predates the failure, the same
check reproduced on a checkout of `origin/main`. If it stands, say so with that run's
link or that reproduction's output.

A fix made in this phase is reviewed before it is pushed, by the reviewers in
[pull request](pull-request.md) its change concerns: fidelity on the diff it
adds, description when the body changed, and occam when what the PR does
changed.

**A CodeRabbit comment is a signal, not an instruction.** Classify each one
against `AGENTS.md`, its references and the code. A real defect goes where
[change](change.md) draws the line: in the task's diff or in work it needs, on
this branch; otherwise on its own branch. A finding that contradicts a rule
here, or misreads the code, is left as it is. Never reply to a thread, never
resolve one, and never tick its autofix checkboxes. A Codex finding is
classified the same way.

**A comment on a top-layer page may be about its structure.** A reviewer asking
why something is said, asking for an example, or adding a caveat to the first
half of a page is saying the spine failed. Do not patch the line the comment is
attached to. Go back to the brief, fix the outline, and run the `content-flow`
reviewer again, as [content flow](content-flow.md) says. A correctness finding
on a page may be fixed by moving the fact into the layer that owns it or cutting
it.

### A red `alignment` is a postmortem

A red `alignment` arrives after the design was chosen, built and passed by our
own reviewers. The lines it names are where a wrong choice shows, and its
proposed resolution is a patch to those lines. Edit nothing until the first two
questions are answered:

1. **Is it true?** Read the whole verdict on the current head with
   `yarn review:coderabbit <n>`, never the one you remember, and check it
   against the code on the head, and against the current `origin/main` for what
   it says already exists. A false one changes no code: the
   measurement or the failing case that refutes it goes in the body, and for a
   verdict read against an older `main` that is the command and its output on
   the current one. An edit to the body has it judged again, so make every
   other edit to the body first, and never push an empty commit for a new
   verdict. A reason alone refutes nothing, and neither does naming the finding
   as set aside. One that names no breach, such as an earlier failure it could not
   settle, claims nothing: a body edit has it judged again. An inconclusive one
   that asks for evidence gets it, or is true. A false one ends
   here.
2. **Which choice produced it?** Put the findings of every round side by side,
   Codex's and our reviewers' too, and ask why the code they name exists, then
   why that does, until the next answer is the task itself. The choice is on that
   path: a function in the wrong package, an answer not asked of its owner, one
   answer written twice by the two halves of the same change, a mechanism the
   task never needed. Stopping at the first better structure is
   stopping early. Then [orient](orient.md) again for that choice, as if nothing
   were written yet.
3. **Change the choice, not the lines.** The findings go with the code that made
   them, and so do the same mistakes nobody named: look for them in the rest of
   the diff. The changed design is a new one, so all four reviewers read it. The
   next red starts again at the first question. Where it is true of the same
   choice, the choice still stands: that is no cue for another patch, and none
   for handing over.
4. **What should have asked?** Name the look-around or the reviewer that let the
   choice through, and write the missing question there, on this branch though the
   task did not ask for it; one the
   idea review could have asked goes in [`escapes`](escapes.md), as
   [refine](refine.md#the-idea-loop) says. Where the question was already
   written, the report says who did not answer it.

#2908 set out to keep the recorder's own cost out of a growth measurement, and
built a recording policy per kind of suite. Round after red round patched the
policy: a validator, a helper, a renamed variable. The first step back only
moved it to another carrier, and the next review found it still wrong. Why it existed was
asked last: a growth run never reads the page, so one variable that turns the
page watch off for that run replaced a change of 43 files. The question was
already [written](escapes.md), as the fifth.

The body and the report name the choice and the question, not a list of patches.
A PR still red after a refutation is not handed over, and the report names what
is contested.

## Handing over

`yarn handover <n>` swaps `agent:debugging` for `agent:done` when you hand over,
and not before. It refuses a draft, a head with a check red or running, a failed
Alignment, and one whose verdict is still due, with the time to run it again. A
head that has none by then, where one is waited for, is handed over, and the report names the verdict as
missing, never as skipped.

**Before the swap, read the comments again on the head you hand over**, once
its checks have finished. `yarn review:coderabbit <n>` prints only CodeRabbit's
comments, so read everybody else's too, inline ones included:

```bash
gh pr view <n> --comments
gh api repos/{owner}/{repo}/pulls/<n>/comments --paginate --jq '.[] | "\(.user.login) \(.path):\(.line // .original_line) \(.body)"'
```

Never report a PR as done, ready or passing while any check is red, or any
check but `site` is still running. Say which check, what it said, and what you did about it.
A `site` still running is named as running.

The report starts from the task as it was set in [refine](refine.md): which
parts are done, where they live, and what is not done. Then the CodeRabbit
and Codex findings you acted on and the ones you set aside, and why. It ends with
the merge, which is the owner's, and nothing else asked of her: every other decision
was the loop's, and is named where it was made.
