# Code forge

## What it is

Wherever the adopter proposes a change and argues about it: GitHub, GitLab,
Bitbucket. It runs the job, holds the artifacts, and carries the conversation
the review attaches to.

## Good at

Being where people already are. A comment on a pull request reaches a reviewer
without asking them to open anything, hold an account, or learn a second place
to look.

## Bad at

Holding a decision durably. A comment is prose; it cannot be queried, cannot be
counted, and is replaced the next time the job runs.

## How it breaks

Its artifact store loses a shard, so a **subject** nobody looked at is
indistinguishable from one that passed. Its API rate-limits the comment update
and the run reports a failure of the machine as a failure of the product.

## How you talk to it

One comment per project, found by a marker and updated in place, plus an exit
code — `0` nothing to review, `1` a **verdict** about the product, `2` the run
did not happen. A project's review is a second comment under its own marker, with
no verdict. The system renders the comment body; the forge's own integration
posts it. A tribunal also verifies the runner's signed token, signs a person in
through a GitHub App and asks whether they can write to the repository.

One thing comes back: an edit of that comment. A tick in its box arrives as an
event outside the change's run, so the forge is asked whether a person may write
and which bots the default branch's config names. It keeps the name of whoever
ticked in the comment for one attempt, and reruns the job. And `variance ask
concurrent` lists the open proposals through the host's adapter — `glab` for a
GitLab host, `gh` for GitHub, each CLI deciding whether it owns the host — each
one's number, head commit, branch, base and changed paths, never its title or
body.

One change is proposed there. When a job of the main branch fails and a merge
explains it, the integration asks the forge to open the pull request that reverts
it. An open revert holds back the next, and two jobs that fail within the same
seconds can each ask for one. The forge makes the revert, and whoever answers
for the branch, a person or an agent, merges it or closes it. Nothing else
crosses.

## Their chart

—
