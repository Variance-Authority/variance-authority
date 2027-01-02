# Variance Authority action

This action runs the `variance` CLI your project already installed over a pull
request. The CLI's exit code sets the check's colour, except that a pull request
is red when the Actions cache has lost the baselines its base branch kept there
([what to do then](https://variance-authority.dev/docs/placement#the-ci-cache)). Around that run, the
action does the three things a command line cannot do for itself:

- It posts the result to the pull request as one comment, updated in place.
- It restores and saves the baselines the Actions cache carries.
- It accepts a change on a run a person asked for, such as a dispatch or the
  run a [tick](#accepting-with-a-tick) starts.

A project with only unit tests has nothing to observe, and
[`Variance-Authority/action/review`](#reviewing-a-project-with-only-unit-tests)
posts its coverage review instead.

```yaml
permissions:
  contents: read # the checkout: a declared block sets the rest to none
  pull-requests: write # the comment

steps:
  - uses: actions/checkout@v7
  - run: npm ci
  - uses: Variance-Authority/action@v1
    with:
      config: variance.config.json
      github-token: ${{ secrets.GITHUB_TOKEN }}
```

`v1` is the major of the action's inputs and outputs, and every release that
keeps them compatible moves it. The action calls the CLI from your
`node_modules`, whatever version your lockfile holds, and downloads nothing
during the run. Do not copy these steps as your setup: the comment they post has
no pictures and nothing to accept with.
[The whole job](https://variance-authority.dev/docs/placement#the-whole-job)
prints the workflow files that give a reviewer both.

Every input is described in [`action.yml`](action.yml). The
[CLI reference](https://variance-authority.dev/docs/cli-reference#run-it-in-ci) covers
running it in CI, including how to accept a change and where the baselines can
live.

Released from
[Variance-Authority/variance-authority](https://github.com/Variance-Authority/variance-authority).
MIT.

## Reviewing a project with only unit tests

`Variance-Authority/action/review` runs your tests, then `variance review
--coverage`, and posts what it wrote as one comment of its own, updated in place
on every push. The comment stays beside a docket and never replaces one. It needs
no `config`: the tests have to run under
[the recorder](https://variance-authority.dev/docs/test-an-edit), for a suite the root `variance.config.json` declares with
`"suites": { "unit": { "kind": "unit", "carry": "actions-cache" } }`.

The job that runs your tests runs the pull request's code, so it holds no write
token. `comment: 'false'` hands the review on as the artifact `variance-review`,
and a second job, which runs none of that code, posts it with `from`:

```yaml
jobs:
  review:
    runs-on: ubuntu-latest
    permissions:
      contents: read # the checkout: a declared block sets the rest to none
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0 # the review reads the change from where it starts
          persist-credentials: false
      - uses: actions/setup-node@v7
        with:
          node-version: 24 # the CLI needs 22.15 or newer
      - run: npm ci
      - uses: Variance-Authority/action/review@v1
        with:
          suite: unit
          test: npx jest
          comment: 'false'

  post:
    needs: review
    if: ${{ !cancelled() && needs.review.result != 'skipped' }}
    runs-on: ubuntu-latest
    permissions:
      pull-requests: write # the comment
    steps:
      - uses: Variance-Authority/action/review@v1
        with:
          from: variance-review
```

With `from` the action checks nothing out, runs no CLI and installs nothing: it
downloads the review, posts the comment and marks the diff. A red test still
uploads the review, so the post job runs and the comment says what ran. One job
with both, and `pull-requests: write`, still works: it is the shape to use only
where every pull request's code is already trusted.

[Review coverage on every pull request](https://variance-authority.dev/docs/review-coverage)
walks through the whole setup, from wrapping the tests to the badge.

`test` is your command, with your package manager: `pnpm exec jest` or `yarn
jest` work the same. The action restores the suite's record from the runner
cache and sets the mainline's record aside for the review. The command runs
the full suite by default on a push to a mainline. On a pull request it
selects the affected files from the restored record and prints how many it
kept. If neither cache provides a recording, the pull request runs the test
files that import a changed file. After the review, the action saves what the
tests ran: on a push to a mainline the record every pull request compares with,
and on a pull request what its next push reads. A red test still reviews and saves, then fails the step with the
test's exit code.

Without `test` the action reviews the record a step before it left, and the
mainline record comes from `against`: the `against-<suite>` output of a `variance
carry take` your workflow ran before the tests.

Coverage has two bases. The record `test` carries, or `against`, is compared with
the suite `suite` names, and only that suite: without `suite` the coverage rows
do not read it. Otherwise a suite
declared with `"carry": "share"` is compared with the record its mainline
published through [the share](https://variance-authority.dev/docs/sharing), and
needs neither `test` nor `against`. Any other suite, and any suite
before its mainline has a record, reads "No baseline available; change cannot be
compared" on every comment.

A pull request checks out as its head merged into the base tip, so a shared
suite compares with a record made before what the base gained since. Merge the
head with the record's commit before this step, and the evidence lists the code
the pull request changed, even when its branch was cut after that commit:

```yaml
- id: merge
  if: github.event_name == 'pull_request'
  env:
    COMMIT: ${{ steps.record.outputs.commit }}
  run: npx --no-install variance carry merge "$COMMIT" --on-conflict stay --format github >> "$GITHUB_OUTPUT"
```

`steps.record` is a step that ran `npx --no-install variance share --suite <name> --format
github`. The merge prints `merged=true` and `checkout=<sha>`, or `merged=false`
when there was no commit or the head conflicts with it.
[Sharing](https://variance-authority.dev/docs/sharing#a-pull-request-that-runs-the-mainlines-changes-too)
has the whole job.

The review needs the commit the change starts from and a diff from it, so check
out every commit: `fetch-depth: 0`, with `filter: tree:0` to leave the trees out.
A clone that lacks that commit fails the step, and the CLI says what to fetch.
With several suites declared, `suite` is required too. On a push there is no pull request, so the review reaches the step summary alone, and a repository's first commit has no start to review from.

A review finds nothing a person must approve, so by default it has no verdict
and no outputs. The step fails when no review could be written, and when the
comment could not be posted: a 500 from GitHub fails it. A token that cannot
write only warns, and the review is still in the step summary. A failed review
posts nothing, so the comment from the last good push stays in place. A project
with a surface as well runs both actions.

### Requiring that a change's functions ran

`fail-on-uncovered: 'true'` turns the count the review prints into a check: the
step posts the comment first, or hands it on, then fails when a changed function holds code no
case ran. Name the job as a required status check in your branch rule, and a
pull request with such a function cannot merge until a case runs it.

```yaml
- uses: Variance-Authority/action/review@v1
  with:
    suite: unit
    test: npx jest
    fail-on-uncovered: 'true'
```

It is a count, not a percentage: one function is enough, and nothing is compared
with a threshold. The step also fails, with no comment, when the record does not
hold the change, or when source changed and nothing shows a run of this change,
because then which functions ran is not known.

A file a run of this change did not load is not in the count: a run that never
loaded a file has no answer about it, and a build script or a configuration file
is often exactly that. The step's log names each one, and the check stays green if
nothing else is counted, so a source file nothing imports passes it, with new
functions or edited ones.

Each changed function no case covered in a run of the change is also marked in
the diff, as a warning on the first lines the change wrote in it. GitHub shows ten
of a step's warnings, so a longer list ends with a note of how many it left out.
A file no suite ran as the tree holds it marks nothing: a record older than the
change has not run what the change wrote. With several suites, a suite that has not run the change answers for
nothing, so a function only that suite reaches is marked until it does.

### Trying selection before it skips anything

Put `variance trial run` in front of the command in `test`, and every test runs on
pull requests. The action adds one line to the review with what selection would
have run, and uploads what the run kept as the artifact `variance-trial-<suite>`.
`variance trial report` reads those artifacts and names every failure selection
would have missed. A trial that fails never fails the tests. Remove the prefix, and
pull requests run what selection chooses.

```yaml
- uses: Variance-Authority/action/review@v1
  with:
    suite: unit
    test: npx --no-install variance trial run --suite unit -- npx jest
```

### Requiring that a change keeps running what the mainline ran

`fail-on-lost: 'true'` fails the step, after the comment, when a suite's base ran
a region no case runs now, or ran a file the checkout still holds and no test
loads. It takes `against`: with no base nothing is compared,
which the step says and does not fail on.

```yaml
- uses: Variance-Authority/action/review@v1
  with:
    suite: unit
    test: npx jest
    fail-on-lost: 'true'
```

### Publishing a badge

`badge: 'true'` publishes the figure `variance coverage` prints first, on a push
to your default branch, for a [shields.io](https://shields.io/badges/endpoint-badge)
endpoint badge. The step writes `regions-run.json` as the one file of a commit
with no parent and pushes it to `refs/badge/<branch>`, replacing what was there,
so the ref never grows a history. The job that runs the tests counts the
figure and hands it on with the review; the job with `from` pushes it, and needs
`contents: write` for that push:

```yaml
  review:
    # ... as above
      - uses: Variance-Authority/action/review@v1
        with:
          suite: unit
          test: npx jest
          comment: 'false'
          badge: 'true'

  post:
    # ... as above
    permissions:
      contents: write # the badge, on a push to the default branch
      pull-requests: write # the comment
    steps:
      - uses: Variance-Authority/action/review@v1
        with:
          from: variance-review
```

Then put the badge in your `README.md`, with your owner, repository and branch
in the URL:

```markdown
[![regions run](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2F<owner>%2F<repo>%2Frefs%2Fbadge%2F<default-branch>%2Fregions-run.json)](https://github.com/<owner>/<repo>/actions)
```

The badge is for a public repository: raw.githubusercontent.com serves a private
repository's files only to a request with a token, and shields.io sends none. A
run with no region counted, or a token that cannot push, warns and leaves the
last badge in place. On a pull request the step does nothing.

### Linking a coverage page

`coverage-page: 'true'` writes `variance coverage --packages --fan-in --format
html`, the repository's coverage over every suite against the mainline's
share rather than the change the comment reviews, and uploads it unzipped as the
artifact `variance-coverage-<suite>.html`, named for the review's `suite`.
The comment and the step summary link it. The
page holds every package with its files, the test files that cover each file by
kind, and every directory no suite loads. It fetches nothing, so it opens from
the link as it is. A page that cannot be drawn or uploaded leaves the comment
to post without the link.

An artifact's link names its run, so with `badge: 'true'` a push to your default
branch also keeps the page where its address stays the same: `coverage.html`,
the one file of a commit with no parent at `refs/coverage/<branch>`, pushed with
the badge and replaced on each push the way the badge is. With `comment:
'false'` the page is handed on with the review, and the job with `from` keeps
it. A token that cannot push,
or a branch that has moved past the run's commit, warns and leaves the last page
in place.
raw.githubusercontent.com serves the file as plain text, so a browser shows its
source: read it with `git fetch origin refs/coverage/<branch>`, or serve it as
HTML from a site of your own.

```yaml
- uses: Variance-Authority/action/review@v1
  with:
    suite: unit
    test: npx jest
    coverage-page: 'true'
```

## Sharding a visual review

`shard: k/n` runs one slice of the suite. A slice is not the suite, so each
shard comments nothing and uploads its report; a last job hands every report
to `reports` and gets the suite's one docket and one check colour:

```yaml
jobs:
  shard:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1/3, 2/3, 3/3]
    steps:
      - uses: actions/checkout@v7
      - run: npm ci
      - id: variance
        uses: Variance-Authority/action@v1
        with:
          config: variance.config.json
          shard: ${{ matrix.shard }}
          comment: 'false'
      - if: always()
        uses: actions/upload-artifact@v7
        with:
          name: variance-shard-${{ strategy.job-index }}
          include-hidden-files: true
          path: |
            ${{ steps.variance.outputs.report }}
            .variance/report.suite-part.json
            ${{ steps.variance.outputs.images }}
  merge:
    needs: shard
    if: ${{ always() }}
    runs-on: ubuntu-latest
    permissions:
      contents: write # the published suite index and costs
      pull-requests: write # the comment
    steps:
      - uses: actions/checkout@v7
      - run: npm ci
      - uses: actions/download-artifact@v8
        with:
          pattern: variance-shard-*
          path: shards
      - uses: Variance-Authority/action@v1
        with:
          config: variance.config.json
          reports: shards/*/report.json
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

`reports` takes one path or glob per line. Given it, the action runs nothing:
it merges the reports with `variance report`, posts one docket, publishes the
suite index and the costs the next build splits by with `variance share
--publish`, and exits 0, 1 or 2 for the whole suite. The publish pushes with
`github-token`, so a checkout with `persist-credentials: false` still
publishes, and nothing writes the token to the clone. The count is written once,
in the matrix. Every report names its shard as `k/n`, so a shard that never
uploaded, a shard given twice, or shards cut two ways exit 2 naming which.
`if: always()` keeps the merge running when a shard found a change and failed
its own job. `accept`, `tick-to-accept` or `commit-baselines` beside `reports`
fails the job and names the input. The merge job's install runs a pull request's
own code with that `contents: write`; a pull request from a fork gets a
read-only token.

How the suite is split is in
[sharding](https://variance-authority.dev/docs/sharding#split-stories-and-routes-the-same-way).

## Restoring Jest's transform cache in a shard

A CI runner starts with an empty disk, so every Jest shard transforms every file
it loads again. On Jest's own suite, a restored cache cut a shard's time by 43%.
`Variance-Authority/action/jest-cache` restores the transform cache a run of the
same shard saved earlier in the week, as the step before the tests:

```yaml
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        shard: [1, 2, 3]
    steps:
      - uses: actions/checkout@v7
      - run: npm ci
      - uses: Variance-Authority/action/jest-cache@v1
        with:
          suite: unit
          shard: ${{ matrix.shard }}/3
      - run: npx jest --shard ${{ matrix.shard }}/3
```

`suite` is a suite the root `variance.config.json` declares, and `shard` is the
shard the job runs, empty for a suite run in one job. The path is the
`cacheDirectory` your Jest's `jest-config` gives by default, and the key holds
the suite, the shard and the ISO week. A week's first green run of each shard
saves, after the job's tests, and a failed job saves nothing; later runs restore
it and transform only what changed since. A pull request whose mainline has
saved no entry that week saves one of its own, which only its later runs read.
No key reaches back to an earlier week, so a new week starts from an empty
cache, and the cache never grows past what one week's shard wrote. A project
where `jest-config` does not resolve restores nothing, and a config that sets
its own `cacheDirectory` is not read: Jest writes there, and nothing is restored
to it or saved from it.

## Sweeping for flakes

`flakes: 'true'` runs `variance run --flakes`: every subject is read twice,
whatever its verdict, so a subject that agrees with its baseline and disagrees
with itself is found before it fails a pull request. The check is red when a
subject read differently twice, even with every verdict green, so leave
`exit-zero-on-changes` off. It costs one
collection per subject and no render, so it runs on a `schedule`, with no pull
request to comment on and the report uploaded as a page:

```yaml
on:
  schedule:
    - cron: '17 3 * * *'

steps:
  - uses: actions/checkout@v7
  - run: npm ci
  - uses: Variance-Authority/action@v1
    with:
      config: variance.config.json
      flakes: 'true'
      comment: 'false'
      report-page: 'true'
```

What a sweep finds and how a flake rate is counted from it is in
[flakiness](https://variance-authority.dev/docs/flakiness).

## Flagging a change this pull request does not explain

A picture can change for a reason that is not in the diff: a clock, a font, data
from a server. `against` names a git ref, and the run follows imports from the
files changed since it. A changed subject made only of components those imports do
not reach is raised near the top of the comment, as *No import path from the
edited files*, with its picture. Every subject is still observed.

```yaml
steps:
  - uses: actions/checkout@v7
    with:
      fetch-depth: 0 # the ref to compare with
  - run: npm ci
  - run: npx --no-install variance index
  - uses: Variance-Authority/action@v1
    with:
      config: variance.config.json
      against: origin/${{ github.base_ref || github.ref_name }}
```

The config needs [`source.dirs`](https://variance-authority.dev/docs/cli-reference#configuration),
and `variance index` writes the
[source index](https://variance-authority.dev/docs/source-index) the run follows.

One changed file the index does not hold, such as a committed snapshot or a
Markdown page under `source.dirs`, makes the run refuse the whole diff. The
comment then says the changes were not checked, and names the file. If such a
file cannot affect a picture, list it in the suite's
[`ignore`](https://variance-authority.dev/docs/changes-before-and-beyond#what-a-suite-ignores):

```json
"suites": {
  "stories": { "kind": "visual", "ignore": ["src/**/*.md", "src/**/*.snap"] }
}
```

The run reads `ignore` when the config declares one suite. The concern means that
no import leads to the change, and no more: a file the component reads by path at
run time is not followed, and neither is an edited file outside `source.dirs`
that the index does not hold, such as one under `public/`. An unstable subject,
and one painted by another renderer, raise none, since the comment already
explains both. Neither does one whose baseline recorded no components.

A job that merges `reports` raises no concern: the merged report does not hold
which files the shards followed.

## Commenting on the edited files

The action also puts a comment in the pull request's diff, on the edited file a
change leads back to. It shows the picture, the component, how many subjects
changed, and the imports from the file to the component. It is on by default, in
a job that has all of these:

- `comment`, which is on unless you turn it off
- `against`, with [the index and the config it needs](#flagging-a-change-this-pull-request-does-not-explain)
- `image-ref-prefix`, since a file with no picture to show gets no comment
- a token with `pull-requests: write`, which a pull request from a fork does not have

```yaml
      against: origin/${{ github.base_ref || github.ref_name }}
      image-ref-prefix: refs/variance/project
```

A job that lacks one works as it does without these comments, with no warning.

| `comment-on-edits` | |
|---|---|
| not set | comments where the job has what they need, and adds none where conversations must be resolved before merging |
| `'true'` | comments there too, and where `comment` is on warns in the log about what else the job lacks |
| `'false'` | writes none |

**Each comment opens a review conversation.** Where the base branch requires
conversations to be resolved before merging, somebody has to resolve each one, so
the action asks GitHub first. When the branch requires it, the log says so and no
comment is added. When GitHub does not say, the log says that
and the comments are added: set `'false'` if they hold your merges.

At most three files get one, those with the most changed subjects first. A file
that has one keeps it, so once a pull request holds three of a project, a new file
is left to the comment in the conversation. The comment is
on the changed lines when the file has one changed block, and on the whole file
when it has more, since the run knows which file an import starts at and not
which line. It says that the edit reaches the component, not that it caused the
change: when several edited files reach it, the one with the shortest chain of
imports has the comment.

A later run edits its own comments. When it has nothing to say on a file any more,
the comment there says that the change is no longer seen, had no picture or was not
compared. When the run could not follow the diff, it says that nobody checked. When GitHub did
not return the pull request's diff, or the images could not be published, the comments
stay as they are, with a warning in the log. A token that may no longer read the
diff or edit a comment is a warning only with `'true'`, and a plain line in the log
without it. A comment stays on the line it was first put on.

The comment in the conversation still holds the verdict, the box and the whole
list. A job that merges `reports` writes none of these, for the reason above. Two
jobs that photograph the same subjects under two project names each write their
own, so give `against` to one of them.

## Accepting with a tick

`tick-to-accept: 'true'` puts a box in the comment, under `to-accept`. A reviewer
ticks it, and the check runs again and accepts in their name. A tick arrives on
the default branch, outside the pull request's cache and its check, so it needs a
second workflow, which reads none of the pull request's code.
[The whole job](https://variance-authority.dev/docs/placement#the-whole-job)
prints it.

A person needs write access, a bot needs
[`signOff` to name it](https://variance-authority.dev/docs/placement#let-a-bot-sign-off)
in the default branch's `variance.config.json`, and the box must go from unticked to ticked on the
head the pull request is still at. Anything else accepts nothing and says why in
that job's log. The tick waits for a run still going, then reruns it: the rerun
renders that commit again and accepts what it renders, as `accept: true` would.
With baselines in the CI cache, the accept holds on that pull request and changes no baseline.
[The CI cache](https://variance-authority.dev/docs/placement#the-ci-cache) lists
when a later run asks again.
The approval row names whoever ticked where a history is kept, as `by`. The rerun's
intent ends `accepted: ticked by @them`, and its log names them. The comment says
`Accepted by` with their name when the rerun accepted something and nothing is left
to review, until the next run rewrites it; the comment's edit history keeps it after
that. With `actions-cache` the accept is saved to the runner's cache. With a git or
LFS store the rerun [commits the images](#committing-the-accepted-images) to the
pull request's branch. The box needs the docket written by a bot or an app:
with a personal token as `github-token` the comment is a person's, the workflow
skips the edit, and the box does nothing.

When the base branch's baselines are gone from the Actions cache and the run
found nothing else wrong, the comment has no box: a tick would record images that
nobody compared with anything. The comment says how to record the baselines
again, as the failed check does. A run that fails for another reason, or a CLI
older than `--lost-baselines`, still leaves the box: do not tick it there.

## Reverting a break

When a job that tests your main branch fails, `Variance-Authority/action/revert`
finds the merge that broke it with
[`variance culprit`](https://variance-authority.dev/docs/cli-reference#culprit-why-a-run-on-a-branch-went-red)
and opens the pull request that reverts it. It never merges that pull request: whoever
answers for the main branch does, a person or an agent. It is the last step of the
job that runs the tests, so it starts at the first job that fails and does not wait
for the others. It reverts what a pull request merged: a commit pushed straight to
the main branch is named, and no revert is opened for it.

### Set up the revert

1. Check that `variance culprit --help` lists `--format`. The action runs the CLI
   your project installed, so update `@variance-authority/cli` when it does not.
2. Create [a fine-grained personal token](https://github.com/settings/personal-access-tokens/new)
   for this one repository, with **Actions** read-only and **Contents** and **Pull requests**
   read and write. It opens the revert as you, and nobody can approve their own
   pull request: when your main branch requires an approval that only you can
   give, set up [a GitHub App](#open-the-revert-as-a-github-app) in place of this
   step and the next.
3. Save it as the repository's Actions secret `REVERT_TOKEN`:
   `gh secret set REVERT_TOKEN` asks for the value.
4. Add the last step of this workflow to the job that runs your tests on the
   main branch, and the two `permissions` to those the job has. When `variance`
   records the suite, add the upload before the step too:

```yaml
name: tests
on:
  push:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1/3, 2/3, 3/3]
    permissions:
      actions: read # the search reads this branch's runs with the job's own token
      contents: read
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npm ci
      - run: npx vitest run --shard ${{ matrix.shard }}
      - if: ${{ !cancelled() }}
        uses: actions/upload-artifact@v7
        with:
          name: variance-records-${{ strategy.job-index }}
          path: node_modules/.cache/variance-authority/test-selection
          include-hidden-files: true
      - if: ${{ failure() && github.ref == 'refs/heads/main' }}
        uses: Variance-Authority/action/revert@v1
        with:
          test: npx vitest run {files}
          records: variance-records-${{ strategy.job-index }}
          setup: npm ci
          github-token: ${{ secrets.REVERT_TOKEN }}
```

`records` names the artifact this job uploaded its
[suite's record](https://variance-authority.dev/docs/execution-record#one-record-for-each-suite)
as, and `{files}` then stands for the test files that failed. A project that
declares no suites uploads its one record the same way. For a suite that
records nothing, leave out the upload, `records` and `{files}`. The whole command
then runs on every tree the search tries. Give it without `--shard`, because the
same shard of another commit can hold other files, and the search would blame the
wrong merge. A job that runs another suite gets a step of its own, with its own
`test` and artifact name.

`setup` makes another commit's tree ready before its tests run. The search runs in
a checkout beside the job's and fetches the history it needs. The job stays busy
until the search ends, so a job with `timeout-minutes` needs room for
[what the search costs](https://variance-authority.dev/docs/cli-reference#culprit-why-a-run-on-a-branch-went-red).

A job that runs in a `container` needs what GitHub's own runners have: `bash` and
the [GitHub CLI](https://cli.github.com) in the image, and a checkout that git trusts.
Git refuses a directory another user owns, so add this step after the checkout:

```yaml
      - run: git config --global --add safe.directory "$GITHUB_WORKSPACE"
```

`github-token` opens the pull request, so it needs
`actions: read`, `contents: write` and `pull-requests: write`. It also decides
whether the pull request's own checks start. GitHub holds the checks of a pull
request opened with the workflow's own token until somebody with write access
approves them, so give an app's token or a personal one. The tests that run again
never see a token you give here.

With the workflow's own token, which is the default, the job itself needs the
write permissions, and every test in it runs with them, the ones that run again
included. The pull request says that its checks wait, and the repository setting
"Allow GitHub Actions to create and approve pull requests" has to be on.

To see an answer before your main branch breaks, give the search a run that
already failed there. It runs on your machine, reads GitHub through the `gh` you
are signed in to, and opens nothing. Use a clone with its full history, and the
system your CI runs on: a test that fails only there passes on yours, and the
answer is a flaky test:

```bash
variance culprit --run <run id or URL> --setup 'npm ci' -- npx vitest run
```

### Open the revert as a GitHub App

The revert is then the app's, and anybody who reviews for you can approve it. An
app's token expires after an hour, so the job makes one when it needs it instead
of reading a saved one:

1. [Register an app](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)
   with the permissions of step 2, and install it on the repository.
2. Save its client ID as the Actions variable `REVERT_APP_CLIENT_ID` and a private key of
   it as the secret `REVERT_APP_KEY`.
3. Make the token right before the revert, and hand it over:

```yaml
      - if: ${{ failure() && github.ref == 'refs/heads/main' }}
        id: app
        uses: actions/create-github-app-token@v3
        with:
          client-id: ${{ vars.REVERT_APP_CLIENT_ID }}
          private-key: ${{ secrets.REVERT_APP_KEY }}
      - if: ${{ failure() && github.ref == 'refs/heads/main' }}
        uses: Variance-Authority/action/revert@v1
        with:
          test: npx vitest run {files}
          records: variance-records-${{ strategy.job-index }}
          setup: npm ci
          github-token: ${{ steps.app.outputs.token }}
```

### Answer the revert

GitHub makes the revert, as its own Revert button does. The pull request links the
failed run and says which tests fail with the merge and pass without it.

- **Merge it** to take the change out. The step never merges.
- **Close it** to keep the change and fix the main branch another way. That merge
  is not reverted again.
- **Put the change back** later with the Revert button of the merged revert, and
  push the fix to the branch GitHub makes for it.

For an agent that answers reverts,
[these steps](https://github.com/Variance-Authority/variance-authority/blob/main/packages/cli/skills/variance-testing/references/answer-a-revert.md)
say what to check before it merges one, how it proves that the main branch
recovered, and when it stops. They come with `@variance-authority/cli`, in its
`variance-testing` skill.

An open revert holds back the next one, because merging it changes what the next
run shows. When two merges broke the branch, the second is reverted after a later
run fails with the first out of the way. Each job that fails searches on its own,
so two that finish within seconds of each other can each open a revert: close one
of them.

### When no revert is opened

When GitHub refuses for any reason but a conflict, the step fails and says why,
such as a token that expired or lacks a permission.

No pull request is opened either, and the job's summary says why, when:

- the tests failed because of a flaky test, their order or the environment
- the search could not tell which merge broke them
- the branch passes again by the time the search ends
- a revert is still open, whether this step or a person opened it with GitHub's button
- that merge was reverted this way before, even if you closed the pull request
- no pull request merged the commit
- the pull request is itself a revert, by the branch GitHub gave it or by a title
  such as `Revert "…"` or `revert: …`
- a tag already holds the merge, so it may be released
- the revert conflicts with later work

## Committing the accepted images

A store committed to git, as files or through git-LFS, accepts by a commit. The
rerun [a tick](#accepting-with-a-tick) starts pushes the images it accepted to the
pull request's head branch, in a commit whose message names who ticked. It needs no
input besides `tick-to-accept`, and it needs the head checked out, as below. When
the branch moved after the tick, the rerun commits nothing. A job that runs in a
`container` also needs a checkout that git trusts, or the commit fails: add
`git config --global --add safe.directory "$GITHUB_WORKSPACE"` after the checkout.

`commit-baselines: 'true'` accepts every changed subject and pushes the images to
the branch a person asked about, so turn it on only for a run a person started.
The accept comes before the comparison: the check is green when what was accepted
renders the same way again. The images are pushed when it is red too, but not when
the comparison could not run. The branch is:

- On a `pull_request` event, the pull request's head branch. The default
  checkout is a merge commit, so check out the head with
  `ref: ${{ github.head_ref }}`.
- On a `workflow_dispatch` of a branch, that branch, which the default checkout
  already is.

Any other run, such as a push or a dispatch on a tag, names no branch to push to,
and the action exits 2 and says so before it accepts anything. The job needs `contents: write`, and a token
other than `GITHUB_TOKEN` if the commit should be checked again without a person
approving the run. The token the checkout is given stays in the clone for that
push, so it reaches every later step with the job's `contents: write`, the
install and the build included: a pull request from a branch of this repository
runs its own code with them, while a fork's pull request gets no secrets and a
read-only token.

## Deleting a pull request's images

`image-ref-prefix: refs/variance/project` puts the leading change's before and
after on the comment's first screen. The action pushes them to
`refs/variance/project/<project>/images/<head branch>`, which needs
`contents: write` in the job that runs the action. That write reaches every step
of the job, the install and the build included: a pull request from a branch of
this repository runs its own code with it, while a fork's pull request gets a
read-only token. The images outlive the branch unless a job deletes them when the
pull request closes, merged or not.
[The whole job](https://variance-authority.dev/docs/placement#the-whole-job)
prints the workflow that does.

It deletes every project's ref for that branch and no other branch's, so
closing `feature` leaves `feature/x`'s images. A fork's pull request is skipped
with a line: its run had a read-only token and pushed nothing.
