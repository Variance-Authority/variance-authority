# Set up visual review in CI

A red check is useful only when the reviewer can act on it from the pull
request: see the pictures, then accept them or have the code fixed. Set up all
of that in the first pull request. A job that only runs `variance run`, or the
action with only `config` and `github-token`, goes red and leaves the reviewer
nothing to press.

This page is for GitHub Actions and a config that lists rendered subjects. A
project with only unit tests uses
[`Variance-Authority/action/review`](https://github.com/Variance-Authority/action#reviewing-a-project-with-only-unit-tests).
On another CI, `variance run` and its exit code work the same, but there is no
comment and no box: use a committed store or a review service, and have the job
print how to accept.

## Let the person choose who accepts, and where

Show the person these three, say which one you recommend and why, and wire the
one they pick. When they have no preference, or cannot be asked, use the first.

| Choose | The reviewer | Good when | It costs |
|---|---|---|---|
| **A box in the comment** (start here) | ticks a box under the pictures; the check runs again and goes green | the repository is on GitHub, and nobody wants images in git | the store is a cache entry, removed after seven days with no run, and recorded again by a dispatch on `main` |
| **Images in git** | runs the workflow on the branch with **accept** ticked; a commit adds the images to the pull request | an image change must be reviewed as a file, or `CODEOWNERS` approves it | images in history, or LFS; a token whose push starts a workflow |
| **A review service** | approves or rejects each subject on a page, then re-runs the check | many subjects change at once, or decisions need a history | a Cloudflare deployment you run |

Look before you recommend. Baselines already tracked by git point to the second;
`baselines.kind: "remote"` is the third. Pull requests that come from forks get
a read-only token, so they get no comment and no box in any of the three.

## Wire the one they chose

Take the workflow from its page, complete. Each input below is part of the
arrangement, not an extra to add later. The linked repository shows the
arrangement at work; its workflow does more or less than yours needs.

| Choice | Config | The action's inputs | Also needed | Take it from |
|---|---|---|---|---|
| A box in the comment | `directory`, `"carry": "actions-cache"`, root ignored by git | `tick-to-accept`, `accept` on a push to `main` and a dispatch, `report-page`, `image-ref-prefix`, `to-accept` | a workflow running `Variance-Authority/action/tick`, which works only once it is on the default branch; one running `Variance-Authority/action/images` | [the whole job](https://variance-authority.dev/docs/placement#the-whole-job), and [one at work](https://github.com/Variance-Authority/example-storybook) |
| Images in git | `directory` or `lfs`, root tracked | `commit-baselines` on a dispatch, `report-page`, `image-ref-prefix`, `to-accept`; never `tick-to-accept`, which saves to the cache | a `VARIANCE_PUSH_TOKEN` secret, which the person creates; the workflow running `Variance-Authority/action/images` | [Git](https://variance-authority.dev/docs/placement#git), and [one at work](https://github.com/Variance-Authority/example-static-site) |
| A review service | `remote` | `report-page`, `to-accept` with the service's address | [the deployment](deploy-a-tribunal.md), and a `variance push` step after the action | [the step](https://variance-authority.dev/docs/cli-reference#run-it-in-ci), and [one at work](https://github.com/Variance-Authority/example-tribunal) |

`image-ref-prefix` needs `contents: write`, which the install and the build then
hold too. When the person will not grant it, leave out that input and the
workflow that deletes the pictures: the comment keeps the report link and the
way to accept.

A run that finds a change fails its step, so the push to a review service names
when it runs, with `id: variance` on the action's step. Without the condition,
the builds that need a decision never reach the service:

```yaml
- if: ${{ !cancelled() && (steps.variance.outputs.exit-code == '0' || steps.variance.outputs.exit-code == '1') }}
  env:
    BRANCH: ${{ github.head_ref || github.ref_name }} # a branch name is untrusted text, so the shell reads it from here
  run: npx variance push --config variance.config.json --branch "$BRANCH"
```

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
   shows the picture before and after, the report link and how to accept.
3. Accept it the way the comment says. The check goes green.

Do steps 1 and 2 and hand the person step 3, since accepting is theirs. If a
part of the comment is missing, fix the setup before you report it done:

| You see | Cause |
|---|---|
| red, and no comment | exit `2`: the run did not happen, and the job's log says why. Or a fork's read-only token |
| a comment with no box | `tick-to-accept` is off, or `github-token` is a person's token, not a bot's |
| a tick that does nothing | the tick workflow is not on the default branch, the person has no write access, or a push came after the comment |
| a comment with no pictures | `image-ref-prefix` is unset, or the job has no `contents: write` |
| the base branch has no baselines | the cache entry expired: dispatch the workflow on `main` with **accept** ticked, then re-run the check |

A subject that is red with no change to the code is not for the reviewer to
accept. Find it with a sweep, below, before you make the check required.

## Add what the project needs next

| When | Add |
|---|---|
| The team wants to see changes before they block a merge | `exit-zero-on-changes: 'true'`: the comment and the way to accept stay, and the check passes. It still fails when the run did not happen |
| The suite is too slow for one job | [`shard` in a matrix, and a last job with `reports`](https://github.com/Variance-Authority/action#sharding-a-visual-review), which posts the one comment |
| Subjects read differently twice | [`flakes: 'true'` on a schedule](https://github.com/Variance-Authority/action#sweeping-for-flakes) |
| CI should run only the tests a change needs | [publish the mainline's record](selection-wiring.md#publish-the-mainlines-record) |
