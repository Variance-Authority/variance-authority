# Set up visual review in CI

A red check is useful only when the reviewer can act on it from the pull
request: see the pictures, then accept them or have the code fixed. Set up all
of that in the first pull request. A job that only runs `variance run`, or the
action with only `config` and `github-token`, goes red and leaves the reviewer
nothing to press.

This page is for GitHub Actions and a config that lists rendered subjects. A
project with only unit tests uses
[`Variance-Authority/action/review`](https://github.com/Variance-Authority/action#reviewing-a-project-with-only-unit-tests).
On another CI there is no box. Use images in git, or a review service whose
deployment takes a stored `token`, and have the job post the comment that
[`variance comment --to-accept`](https://variance-authority.dev/docs/cli-reference#run-it-in-ci)
renders, so the reviewer still reads how to accept.

## Let the person choose who accepts, and where

Show the person these three, say which one you recommend and why, and wire the
one they pick. When they have no preference, or cannot be asked, follow what the
repository already does: baselines tracked by git mean images in git, and
`baselines.kind: "remote"` means a review service. With neither, use the box.

| Choose | The reviewer | Good when | It costs |
|---|---|---|---|
| **A box in the comment** | ticks a box under the pictures; the check runs again and goes green | the repository is on GitHub, and nobody wants images in git | the store is a cache entry, removed after seven days with no run, and recorded again by a dispatch on `main` |
| **Images in git** | ticks the same box, or runs the workflow on the branch with **accept** ticked; a commit adds the images to the pull request | an image change must be reviewed as a file, or `CODEOWNERS` approves it | images in history, or LFS; a token of your own, or a person starts the check on that commit |
| **A review service** | approves or rejects each subject on a page, then re-runs the check | many subjects change at once, or decisions need a history | a Cloudflare deployment you run; an approval moves the baseline before the merge |

Ask whether pull requests come from forks. A fork's run gets a read-only token
and no secrets, so in all three it has no comment and nothing to press. With the
box, the push to `main` accepts after the merge, so a required check blocks that
merge. With git, a maintainer commits the images by hand. With a service, the
run cannot read the baselines, so it is red with exit `2` whatever it changed.
Tell the person this before they make the check required.

## Wire the one they chose

Start from the workflows on the linked page and keep every input they set: each
one is part of how the reviewer accepts. An example repository shows a smaller
setup: read it, and do not copy it.

| Choice | Take it from | What the person must do or grant |
|---|---|---|
| A box in the comment | [the whole job](https://variance-authority.dev/docs/placement#the-whole-job), three workflows; example: [a Storybook set up to accept by the box](https://github.com/Variance-Authority/example-storybook) | merge the tick workflow: the box works only once that file is on the default branch |
| Images in git | [Git](https://variance-authority.dev/docs/placement#git), which changes the whole job; example: [built HTML pages with images in git-LFS](https://github.com/Variance-Authority/example-static-site), accepted by the box or by a run with **accept** ticked | save a `VARIANCE_PUSH_TOKEN` secret, or a person starts the check on each commit with images; merge the tick workflow, as for the box above |
| A review service | [A review service](https://variance-authority.dev/docs/placement#a-review-service), which changes the whole job | [deploy it](deploy-a-tribunal.md); that run prints the config, and `id-token: write` to add to the job's permissions: keep the others |

Never set `tick-to-accept` with a service: a tick accepts into the CI cache or
the branch, and a service reads neither.

The pictures in the comment need `contents: write`, which the install and the
build then hold too. When the person will not grant it, set `contents: read` and
leave out `image-ref-prefix` and the workflow that deletes the pictures: the
comment keeps the report link and the way to accept. Images in git need the
write anyway, for the commit.

The action also comments on the edited files a change leads back to, in the pull
request's diff, with the picture. It is on by default, and posts only in a job
that gives it `against`, which needs a `variance index` step before the action,
`source.dirs` in the config, and `image-ref-prefix`. Add them as
[the edited file](https://variance-authority.dev/docs/placement#see-the-change-on-the-edited-file)
shows, and tell the person that `comment-on-edits: 'false'` turns these comments
off. Each one opens a review conversation: where the base branch requires
conversations to be resolved, none is added unless the person chooses
`comment-on-edits: 'true'`.

A repository that publishes packages also needs
[the cache kept out of its release](https://variance-authority.dev/docs/placement#keep-the-cache-out-of-your-release)
when the store is in the cache.

## Prove that a person can act on a red

Setup is done when somebody has turned a red check green from the pull request:

1. Merge the workflows, and record the first baselines. With the box, the push
   to `main` records them. With git, dispatch the workflow with **accept** ticked
   on a new branch, and merge the images it commits. With a service, approve the
   first build.
2. Open a pull request that changes one color. The check is red, and its comment
   shows how to accept, the report link, and the picture before and after when
   `image-ref-prefix` is set.
3. Accept it the way the comment says. The pull request's check goes green. With
   git, read the check on the commit that adds the images.

Do steps 1 and 2 and hand the person step 3, since accepting is theirs. If a
part of the comment is missing, fix the setup before you report it done:

| You see | Cause |
|---|---|
| red, and no comment | exit `2`: the run did not happen, and the job's log says why. Or `github-token` is not passed, the job has no `pull-requests: write`, or the pull request is from a fork |
| a comment with no box | `tick-to-accept` is off. Or the base branch's baselines are gone from the cache: the comment says so, and names the run that records them again |
| a tick that does nothing | the tick workflow is not on the default branch, the person has no write access, it was a bot that `signOff` in the default branch's `variance.config.json` does not name, the tick workflow is an older copy whose `if` skips every bot, a push came after the comment, or `github-token` is a person's token, not a bot's |
| a comment with no pictures | `image-ref-prefix` is unset, or the job has no `contents: write` |
| no comment on an edited file | `against`, `source.dirs`, `variance index` or `image-ref-prefix` is missing; set `comment-on-edits: 'true'` for one run, and the log warns about a missing input. Or the log says that the base branch requires conversations to be resolved, or the edited file is outside `source.dirs`, or no edited file leads to what changed |
| images committed, and no new check | `VARIANCE_PUSH_TOKEN` is unset, and GitHub holds the run for a commit pushed with `GITHUB_TOKEN`: somebody with write access presses **Approve workflows to run** on the pull request, or the secret is set |
| with the box, the base branch has no baselines | the run on `main` has not finished: re-run the check after it. Or the cache entry expired: dispatch the workflow on `main` with **accept** ticked, then re-run. Never do that with images in git, where it pushes to `main` |

A subject that is red with no change to the code is not for the reviewer to
accept. Find it with a sweep, below, before you make the check required.

## Add what the project needs next

| When | Add |
|---|---|
| The team wants to see changes before they block a merge | `exit-zero-on-changes: 'true'`: the comment and the way to accept stay, and the check passes. It still fails when the run did not happen or could not observe a subject |
| The suite is too slow for one job | [`shard` in a matrix, and a last job with `reports`](https://github.com/Variance-Authority/action#sharding-a-visual-review), which posts the one comment. That comment has no box and no pictures, so set `report-page: 'true'` on the last job for one page that holds every shard's pictures, and choose a review service or images in git. With a service, give the last job's action step `id: variance`, which the push step's `if` reads, and keep [the service's push step](https://variance-authority.dev/docs/placement#a-review-service) after it, with `shards/*/report.json` added to its `variance push`, which sends one build with every shard's images. The shards do not push, but they read the baselines from the service: add `id-token: write` to the last job's `permissions`, and give the shard job `contents: read` and `id-token: write`. With git, keep one unsharded job that a dispatch with **accept** runs, and name it in the last job's `to-accept` |
| Subjects read differently twice | [`flakes: 'true'` on a schedule](https://github.com/Variance-Authority/action#sweeping-for-flakes) |
| CI should run only the tests a change needs | [publish the mainline's record](selection-wiring.md#publish-the-mainlines-record) |
