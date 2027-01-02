# Where baselines live

Approved images have to sit somewhere between runs, one per **subject** — the
named UI state a baseline belongs to, such as a story or a test. Where they sit
has no say in a verdict. It decides **who has the bytes when the next run
starts**, and what that costs. Already running the check? [Require it, add a second
project, upgrade or remove it](#after-the-first-accepted-change).

There are three answers and no default. Set `baselines.kind` explicitly.

| `baselines.kind` | the bytes are | you set up | you pay |
|---|---|---|---|
| `directory` | files in a folder you commit | a path | binary blobs in the git history |
| `lfs` | the same files, through the LFS filter | `git lfs install` | LFS storage and bandwidth |
| `remote` | nothing in the repository | a deployment and a token | a network hop, and a run that cannot call it stops |

`directory` can also use a root git ignores, which your CI keeps in its cache:
nothing lands in git history, and a tick accepts a change. [The whole
job](#the-whole-job) prints that workflow, and [who accepts a
change](#who-accepts-a-change) compares all three.

## Durable baselines

```bash
npm install --save-dev @variance-authority/cli
```

Baselines outlive a run only under `"retention": "durable"` in the config. The
other mode, `ephemeral`, renders both sides inside a single run and keeps
neither past it, so there is nothing to place. Everything below is about
`durable`.

## Committed means committed

`directory` and `lfs` both put baselines in your work tree, and both depend on
one thing nothing in this tool can check for you: **the root is tracked, and it
is pushed**, or your CI restores it from its cache before every run. A successful
lookup with no baseline reports that subject as `new`. A partial or unreadable
pair is a store error. Accepting a new subject records the reviewed capture as
its first baseline.

The trap is a wildcard. `.variance/` is the conventional output directory, it
contains a report and images that genuinely are per-run junk, and a repository
that ignores the whole of it ignores the baselines under it too. If the root
lives there, exclude the contents rather than the directory, so git still
descends:

```gitignore
.variance/*
!.variance/baselines/
```

`variance doctor` is the readback. It lists each renderer identity the
root's records name, with a count of baselines, and says whether this machine's
identity is one of them — an empty root on a clean checkout is a store nobody committed, and it reads exactly the
same as a store nobody has written to yet.

## What a committed baseline is called

A committed baseline is reviewed as a file in a pull request, so it is named
for what it is an image of: the story or test, and its variant. A change to the
primary button lists `Ui/Button/Primary-chromium.webp` and its `.json` record,
and nothing about the machine that painted it. That machine — renderer, browser
engine version, platform, device scale factor and fonts — is written into the
record. An image painted on another machine is still compared, and the field
that differs is named as the cause, so where a baseline is stored has no say in
a verdict.

Under `directory` and `lfs`, `baselines.path` names each file. It is a template
under `baselines.root`, the store adds `.webp` and `.json`, and when you set none
it is `{title}/{name}-{engine}`. For a Storybook story titled `Ui/Button` and a
Playwright test `checkout › empty cart`, a run writes:

```
baselines/Ui/Button/Primary-chromium.webp
baselines/Ui/Button/Primary-chromium.json
baselines/Ui/Button/Primary__dark-chromium.webp
baselines/Ui/Button/Primary__dark-chromium.json
baselines/checkout/empty-cart-chromium.webp
baselines/checkout/empty-cart-chromium.json
```

The `.json` record is the attribution: which machine painted the image, from
which document, with which fonts missing. It stays text, and reviewable, in
every placement. A labelled image — a second viewport or state of one subject —
appends the label to the name after `__`.

The image is a lossless WebP: every pixel you accepted, in about a quarter of
the bytes of the PNG that was captured. A fully transparent pixel keeps only its
transparency, not the colour under it, which no comparison can see. It is
encoded once, by `sharp` on the machine that accepts, and never while a run
compares. A baseline committed as a `.png` before is read as it is,
and its next accept replaces it with the `.webp`. A WebP holds at most 16,383
pixels on a side, so an accept refuses a taller page by name.

| token | what it is |
|---|---|
| `{title}` | the story's title, or the test's `describe` path, one directory per level |
| `{name}` | the story's name, or the test's own title |
| `{id}` | the whole subject id, as one file name |
| `{file}` | the name of the file that declares the subject, such as `Button.stories.tsx` |
| `{dir}` | the directory of that file, from the repository root |
| `{engine}` | the browser engine's family: `chromium`, `firefox` or `webkit` |
| `{project}` | the Playwright project that ran the test, by its `name` |

A character a file name cannot carry is written `-`, so `checkout › empty cart`
is `checkout/empty-cart`. A `/` inside a title starts a directory, in a
`describe` title as in a story title, so `describe('cart/checkout')` files its
tests under `cart/checkout/`. `{file}` and `{dir}` name files that exist, so
they are checked rather than cleaned.

The path is made of names, so a name that changes moves the baseline. Rename a
story, a test, a `describe` block or a file under `{dir}` or `{file}`, or edit
the template, and the next run finds nothing at the new path: the subject is
`new`, and the run notes the file at the old path as a baseline it did not
plan. Accepting writes the new file; you delete the old one in the same pull
request.

Without `{engine}`, every engine writes the one file. With it, Chromium and
WebKit keep a baseline each. Nothing finer is in the path: two machines that
both paint Chromium write the same file, the record says which one did, and the
last one to accept is the baseline the other compares against. The other machine
still reads unchanged or changed as its pixels say, with the field that differs
named as the cause. When a laptop and CI take turns accepting, each accept
rewrites the record even where no pixel moved; [the records](#the-records-if-the-diffs-are-the-problem)
can live outside version control for that.

Two subjects that render one path stop the run before anything is compared, and
the message names both subjects and the template. The `.json` record names the
subject it was accepted for, so this holds across runs too: a shard, a worker
or a later run that renders an accepted path for another subject stops on it. A
store never numbers its way around it, because a suffix that depends on which
subject was planned first gives your approved image to the other subject when
the order changes. Two paths that differ only in case are the same path,
because a checkout on macOS or Windows writes them as one file.

Two Playwright projects run one test as one subject. When they differ only in a
device scale factor, a colour scheme or a viewport, they paint two images for
one path, and the run stops naming both projects. Put `{project}` into the
fixture's `varianceBaselinePath`, such as `{project}/{title}/{name}-{engine}`,
and each project keeps its own, as in the
[guide to mobile screens](mobile-visual-testing.md). Only the fixture takes `{project}`: the CLI and
the Vitest plugin have no projects to fill it with, and refuse it.

The record names the project too, and the fixture knows which projects the
config still runs. Rename a project and the first run under the new name takes
over the baseline the old name left, since nothing runs as the old name to
claim it. A path still claimed by a project the config runs stops the run.

### A parallel folder

```jsonc
// variance.config.json
{
  "project": "todomvc",
  "profile": "chromium",
  "viewport": { "width": 1280, "height": 800 },
  "retention": "durable",
  "subjects": { "kind": "list", "ids": ["home"], "collector": "./collector.mjs" },
  "baselines": { "kind": "directory", "root": "baselines" },
  "report": ".variance/run.json"
}
```

Take the default when the baselines are a corpus rather than part of a
codebase — something you back up, prune, or point a bucket at. Every image is
under one root, in a tree that mirrors your story titles and `describe` blocks,
so a reviewer finds `Ui/Button` in the diff where the sidebar shows it.

### Beside the code

An excerpt — this replaces the `baselines` key of the full
`variance.config.json` above, and the rest of that file is unchanged:

```json
{
  "baselines": { "kind": "lfs", "root": ".", "path": "{dir}/__baselines__/{file}/{name}-{engine}" }
}
```

Take this one when the baselines belong to code in the same repository, which in
a monorepo is every time. With the root at the repository and `{dir}` first, an
image lands next to the file that declares its story or test, so it arrives
with the checkout, moves with the `git mv` that moves the file, is deleted by
the commit that deletes it, and shows up in the diff of the directory that
caused it:

```
src/ui/Button/Button.stories.tsx
src/ui/Button/__baselines__/Button.stories.tsx/Primary-chromium.webp
src/ui/Button/__baselines__/Button.stories.tsx/Primary-chromium.json
e2e/checkout.spec.ts
e2e/__baselines__/checkout.spec.ts/empty-cart-chromium.webp
e2e/__baselines__/checkout.spec.ts/empty-cart-chromium.json
```

The declaring file comes from the host. Storybook's index names the file of
every story, and the [Playwright fixture](../packages/playwright-test) and the
[Vitest plugin](../packages/vitest-browser) name the test file. A subject no
file declares — a route listed in the config — has no `{dir}`, and a template
that needs one refuses it by name; give that suite a template without `{dir}`
or `{file}`.

The fixture and the plugin open their own stores, so the template is theirs to
take too: `varianceBaselinePath` for the fixture, `baselinePath` for the plugin,
with the same tokens.

`{dir}` is available to `directory` too. Under either backend the images sit
next to code people edit, so they turn up in every diff and every clone; `lfs`
is what keeps the image bytes out of the git history.

`createLfsStore` writes its own `.gitattributes` in the root, with a pattern made
from the template, so only files the template can name go through LFS. Under
this template that is `**/__baselines__/*/*-*.webp`. The default template's
pattern is `*-*.webp`, which at a root of `.` would also take every hyphenated
icon, fixture and screenshot in the repository, so the config refuses that
pair. Give the template a directory of its own, such as `__baselines__`, give
the baselines a root of their own, or set `baselines.pattern` yourself.

A root that already tracks `*-*.png` keeps that entry, so the PNGs committed
before stay in LFS, and the store adds the `.webp` entry beside it. A
`baselines.pattern` you set yourself is written as you gave it, and one that
does not end in `.webp` or `*` is refused, because it would leave every kept
image out of LFS.

`directory` at a root of `.` is refused on the same template for the same
reason: the action commits back what the glob names, and `*-*.webp` from the
repository root would stage every hyphenated image in it.

## Somewhere else entirely

An excerpt of the same `baselines` key. `endpoint` is the deployment you run and
`token` the credential it accepts:

```json
{
  "baselines": { "kind": "remote", "endpoint": "https://variance.internal", "token": "…" }
}
```

Nothing is committed and nothing is cloned, which is the point: unlike
`directory` or `lfs`, there is no CI bot pushing updated baseline images back
onto the pull-request branch, and no hosted-storage quota sized for a growing
corpus — this store can outgrow what anyone wants in a work tree. `variance
accept` writes through, so approval stops being a commit.

The bill is round trips. Most subjects settle from the sidecar alone — 32 hex
characters, no image fetched — and across a network that saving is spent
straight back on one request per subject. So the run declares its working set:
after selection, `variance run` names the subjects it is going to look up,
and the store fetches their sidecars for this machine's identity in **one**
request. Subjects a filter ruled out are not named, and a subject with no
baseline comes back as an answer rather than as a miss, so a first run costs one
request too.

The declaration is a hint, not a requirement. A store that does not serve
`/baseline/working-set` answers it with a 404 and the client falls back to one
request per key, which is what a deployment of
[`tribunal`](../packages/tribunal/README.md) does. No **verdict** changes
either way — the verdict is the one word a run reports per subject,
`unchanged`, `changed`, `new` or `ignored`, and it is decided
by the comparison rather than by how many requests fetched the baseline.

An unavailable endpoint, a rejected request or an invalid response raises
an error. A successful lookup with no baseline gives `new`. A capture
alone leaves it unapproved. Treating an outage as a miss could lead a
reviewer to approve a replacement for a baseline that still exists.

The serving half is `serveRasterStore` from
[`@variance-authority/remote/store`](../packages/remote/README.md), which binds
loopback; a deployment CI can call is either that behind a proxy you run, or
the [`tribunal`](../packages/tribunal/README.md) Worker, which serves the same
paths on D1 and R2.

## Who accepts a change

A red run needs somebody to look. Where the baselines live decides who accepts
what they saw, and when it becomes the baseline. There are three arrangements,
and each puts the approval somewhere else:

| baselines live in | config | a change is accepted by | the record of it is |
|---|---|---|---|
| the CI cache | `directory`, root ignored by git | a tick in the pull request's comment, a dispatch of the workflow with `accept`, and a push to `main` | the accepting run's log, which names who ticked; the run's page, which names who dispatched; and the push |
| git | `directory` or `lfs`, root tracked | a commit on the pull request's branch, pushed by a tick in the comment or by a dispatch with `accept` on that branch, and reviewed with the code | the commit and the pull-request review |
| a review service | `remote` | an approval or a rejection per subject, on the service's page | the service's decisions |

They also differ in what an accept on one pull request means to the others:

| baselines live in | an accept on a pull request | another pull request changes the same picture on `main` |
|---|---|---|
| the CI cache | passes that difference on this pull request, and changes no baseline until the merge | you are asked again only if it changed the part you accepted, or the picture's size. Removing an ignore rule later does not ask about what it hid in a picture you accepted |
| git | commits the baseline to the branch | git reports a conflict in the image, and you accept again |
| a review service | changes the baseline for every pull request at once | the next run compares with whatever was approved last |

On GitHub, `Variance-Authority/action` runs any of the three, and the config's
`baselines` section chooses. With the CI cache, the action accepts on the run a
tick starts, and its `accept` input on a dispatch or a push to `main`. With git,
the run that a tick or a dispatch starts pushes the accepted images to the pull
request's branch. With a review service, a
`variance push` step after the action sends the run there, as
[A review service](#a-review-service) prints it.

The action reads the report of `variance run`. Baselines that a Playwright test
compares by itself, through `@variance-authority/playwright-test`, have no such
report, so their pull request gets no comment and no box. [Review a change on a
pull request](start-playwright.md#review-a-change-on-a-pull-request) says how
those are accepted.

### The CI cache

A pull request that changes a picture gets a red check and a comment with the
pictures and a box that accepts them. To set that up, copy
[the whole job](#the-whole-job). The rest of this part says how long the
baselines last and what an accept does.

The baseline root is ignored by git on purpose, and the CI job restores it from
the runner's cache before every run, so the cache decides how long the baselines
last. Without the restore, a run starts with an empty root and reports every
subject `new`, as [Committed means committed](#committed-means-committed)
describes.

If the same repository publishes packages, read
[Keep the cache out of your release](#keep-the-cache-out-of-your-release) before
you copy the job.

A reviewer reads the report and ticks the box the comment carries under **To
accept**, which the action's `tick-to-accept` input puts there. The tick runs the
pull request's check again, and that run accepts every changed subject, compares
again, and saves what you accepted in a cache entry of the pull request's own. A
subject that is still unstable, an observation that errored, or a subject that
was not observed fails that second comparison even right after an accept. The
check is then red and names it, and the accept is saved all the same, so one such
subject costs no other subject its accept.

An accept turns this pull request's check green and changes no baseline. What
`main` compares with changes when `main` itself is drawn and saved. The entry holds two pictures of each subject you
accepted: the baseline it was compared with, and the one you accepted. A later
run compares every subject with the newest baseline saved on `main`, and where
one differs, it asks whether you already accepted that difference:

| Since you accepted | The next run on your pull request |
| --- | --- |
| Nothing moved | Stays green. |
| Another pull request changed the same picture on `main` somewhere else, and your branch has taken `main` in | Stays green. |
| `main` changed the picture inside the part you accepted | Asks again. |
| `main` changed it right at the edge of that part | Asks again until your branch has taken `main` in. |
| Your branch draws something you did not accept | Asks again. |
| The picture's size changed on `main` or on your branch | Asks again, because a place in one picture is no longer known to be the same place in the other. |
| `main` stored its first picture of the subject, and it differs from yours | Asks again. |

The run prints which subjects it passed on your accept. For one it asks about
again, the report says what moved. A change that pushes the rest of the
picture down counts as a change to everything it moved. Nothing reruns a check
when `main` moves, so a green check stays green until the next push to the pull
request or a rerun.

A person needs write access to accept, and a bot needs
[the project to name it](#let-a-bot-sign-off). The accepting run's log names
whoever ticked. The box belongs to the head it was written for, so a push brings
a new one, and a box ticked after a push accepts nothing. The tick arrives as an
edit of the comment, outside the pull request's check, so it needs a second
workflow, which [the whole job](#the-whole-job) prints.

Merging is the second accept. A push to `main` accepts what `main` renders,
whether the pull request's check was green, red, unfinished, or never run because
the project is new: you judge a change on its pull request, and what you merge is
what `main` draws. The push saves as the tick's run does, so a push whose
second comparison fails is red and still records what `main` renders. Every
pull request, including one that was already open when that push landed, compares
against the newest store saved on `main`.

A dispatch is the third. Run the workflow from the Actions tab with **accept**
ticked, and it accepts what that branch renders into the branch's own cache
scope. A pull request's run reads its own scope and its base branch's, not its
head branch's, so on a pull request the tick is the accept. A dispatch on `main`
records what `main` renders without waiting for the next push.

Nothing lands in git history, and approval is a tick rather than a review of a
diff. A push after an accept does not dismiss a reviewer's approval of the pull
request, and it does not need to: a push that changes a pixel turns the check
red again. The store lasts as long as GitHub keeps the cache entry. GitHub
removes an entry nothing has restored for seven days. The next pull request then
has nothing to compare against, so its check goes red, and the check and the
comment say so. That comment has no box. Dispatch the
workflow on `main` with **accept** ticked to record the store again, then re-run
the check.

In a job with a `container:`, another user owns the checkout, and git refuses to
read it. The action handles that, except in two cases, where the check passes
with a warning instead of going red: the checkout step has a `path:`, or the
image's git is older than 2.38. In either case, add a step after the checkout
that runs `git config --global --add safe.directory "$GITHUB_WORKSPACE"`, with
`/<path>` after `$GITHUB_WORKSPACE` when the checkout has a `path:`.

A pull request from a fork runs with a read-only token, so it gets no
comment and no box: its change is accepted by the push to `main` after the
merge, and a required `variance` check that is red blocks that merge.

#### The whole job

A pull request that changes a picture gets a red check and one comment. The
comment shows the leading change before and after, links the full report with
every image, and ends with a box. A reviewer ticks the box, and the check runs
again and goes green. The next push is compared again.

You add three workflow files and set `retention` and `carry` in the config. Leave
a file or `carry` out and a reviewer loses a part of that:

| You add | Without it |
|---|---|
| `variance.yml` | nothing compares and nothing comments |
| `variance-tick.yml` | the box is in the comment, and ticking it does nothing |
| `variance-images.yml` | the pictures of closed pull requests stay in the repository |
| `carry` in the config | an accept is not kept for the next run |

The config you already run keeps its `subjects`, and sets these two keys.
`carry` names who keeps the root between jobs, and `actions-cache` is the
runner's cache, which the action restores before the run and saves after an
accept:

```json
"retention": "durable",
"baselines": { "kind": "directory", "root": ".variance/baselines", "carry": "actions-cache" }
```

Git ignores the root, on purpose here, since the cache holds it:

```gitignore
.variance/
```

Git keeps tracking a root you already committed, and every checkout then restores
those files, so run `git rm -r --cached .variance` once.

The first workflow compares and comments. Save it as
`.github/workflows/variance.yml`:

```yaml
name: variance

on:
  push:
    branches: [main]
  pull_request:
  merge_group: # a merge queue's own commit
  workflow_dispatch: # Run workflow, in the Actions tab
    inputs:
      accept:
        description: Accept what this branch renders
        type: boolean
        default: false

permissions:
  contents: write # the checkout, and the pictures in the comment
  pull-requests: write # the comment

jobs:
  variance:
    if: github.event_name != 'merge_group' # a skipped job reports success
    concurrency:
      group: variance-${{ github.ref }} # one comment, written by one run at a time
      cancel-in-progress: "${{ github.event_name == 'pull_request' }}" # a push replaces its pull request's run
    runs-on: ubuntu-24.04 # a pinned image: the runner paints the baselines
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0 # the action reads the base branch's config, and cannot fetch it without the token
          persist-credentials: false # git keeps no token for the install and the build
      - uses: actions/setup-node@v7
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npm run build-storybook

      - uses: Variance-Authority/action@v1
        with:
          config: variance.config.json
          github-token: ${{ secrets.GITHUB_TOKEN }}
          report-page: true # the report the comment links to, images included
          image-ref-prefix: refs/variance/project # the pictures in the comment
          accept: "${{ github.event_name == 'push' || inputs.accept }}"
          tick-to-accept: 'true'
          to-accept: 'check the report, then tick the box below'
```

The second runs that job again when a reviewer ticks the box. Save it as
`.github/workflows/variance-tick.yml`. GitHub runs it from the default branch
only, so the box starts to work once this file is merged:

```yaml
name: variance tick
on:
  issue_comment:
    types: [edited]

permissions:
  actions: write # the rerun
  contents: read # the names in `signOff`
  pull-requests: write # the name, in the comment

jobs:
  tick:
    if: github.event.issue.pull_request && github.event.comment.user.type == 'Bot' && contains(github.event.comment.body, 'variance-tick') && contains(github.event.comment.body, '- [x]')
    runs-on: ubuntu-latest
    timeout-minutes: 60
    concurrency:
      group: variance-tick-${{ github.event.comment.id }}
      cancel-in-progress: false
    steps:
      - uses: Variance-Authority/action/tick@v1
```

The third deletes a pull request's pictures when it closes, merged or not. Save it
as `variance-images.yml` beside the other two:

```yaml
name: variance images
on:
  pull_request:
    types: [closed]

permissions:
  contents: write # deleting the refs

jobs:
  images:
    runs-on: ubuntu-latest
    steps:
      - uses: Variance-Authority/action/images@v1
        with:
          image-ref-prefix: refs/variance/project
```

It deletes every project's ref for the closed branch and no other branch's. A
fork's pull request is skipped with a line, since its run could push nothing.

To see it work, merge the three files, wait for the run on `main` to finish, then
open a pull request that changes one color. Expect a red `variance` check and a
comment with the picture before and after, the report link and the box.

`report-page` uploads the report as an artifact of the run, so a reviewer opens it
from the comment before ticking the box. The images are pixels of your product,
and they stay for your artifact retention period.

`image-ref-prefix` puts the leading change's before and after in the comment. Use
`refs/variance/project` as written: the action adds your project's name and the
branch to it. The refs are outside `refs/heads/`, so a clone does not fetch
them. Anyone who can read the repository can read them.
The push needs `contents: write`, and a job's permissions cover every step in it,
the install and the build included: a pull request from a branch of this
repository runs its own code there, while a fork's pull request gets a read-only
token. If your install or build must not run beside a write token, set
`contents: read` and leave out `image-ref-prefix` and the third workflow. The
comment then has the report link and the box, and no pictures.

`accept` is on for a push to `main` and for a dispatch with **accept** ticked. On
a pull request's own runs it is off, and the tick accepts: the run it starts
reads the tick and accepts as `accept` would. Keep `accept` off every other run.
A run that accepts on every push promotes the regression the check was added to
catch.

The group is the ref, so one pull request's runs, or `main`'s, go one at a time
and two never write the comment or the store at once. On a pull request, a push
cancels the run still going for the commit before it: its report is of a head
nobody reviews, and its box would accept nothing. A run the tick started is
cancelled the same way, and the push brings a new box. On `main` a running push
finishes, so each one records what `main` renders. A run that is still waiting
gives way to a newer one in its group, as GitHub does for every group. On `main` a
newer push accepts as well, and a dispatch accepts only with **accept** ticked.

A [merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue)
waits for the required check, `variance` here, on its own commit, and only
`merge_group` starts a workflow there. The job answers by skipping, which reports
success. It does not compare, because the pull request's accept is in that pull
request's cache scope, which the queue's run cannot read: every change a person
accepted would go red. Without a queue the event never fires.

So nothing compares the queue's commit. Two accepted pull requests that change a
picture only together land unchecked, and the push to `main` records the result.
A pull request that repairs it goes red against that store, and a person accepts
it. With baselines in [git](#git) the accept is in the pull request's commits, so
the queue's commit carries it, and a job without this skip can compare there.

Keep the queue's *Only merge non-failing pull requests* setting on. With it off, a
pull request that failed required checks can join a group as long as the last one
in the group passed, and `variance` passes for every group.

A subject with no baseline reports `new` and the check stays green, so the pull
request that adds variance is green, and its comment says nothing was compared.
Once it merges, the push to `main` records a store. A pull request checked before
that push finishes is red: re-run it after. A pull request into any other branch
gets a warning instead, because that branch may never have recorded a store.

For a [served route](start-routes.md#run-it-in-ci), replace `npm run
build-storybook` with the step that builds or starts what the collector reads.

#### See the change on the edited file

The comment in the conversation lists what changed. The run can also put a
picture in the pull request's diff, **on the edited file the change leads back
to**. A reviewer who reads `tokens.css` sees there, before and after, a button
that the edit reaches, how many subjects changed, and the imports that connect
the two. At most three files get one.

These comments are on by default, in a job that publishes its pictures with
`image-ref-prefix` and has `pull-requests: write`, as the workflow above does. It
lacks only what tells the run which files were edited and what imports them, so
add that:

1. In `variance.config.json`, name the directories your components are in, from
   the top of the repository:

   ```json
   "source": { "dirs": ["src"] }
   ```

2. In `variance.yml`, write the [source index](source-index.md) before the
   action, and give the action the branch to compare with:

   ```yaml
         - run: npx --no-install variance index
         - uses: Variance-Authority/action@v1
           with:
             # the inputs above, and:
             against: origin/${{ github.base_ref || github.ref_name }}
   ```

Every subject is still compared. To turn the comments off and keep the rest, set
`comment-on-edits: 'false'` on the action.

Each comment opens a review conversation. Where GitHub says the base branch
requires conversations to be resolved before merging, none is added unless you
set `comment-on-edits: 'true'`. The action's README lists [what each comment says
and when none is written](https://github.com/Variance-Authority/action#commenting-on-the-edited-files).

#### Let a bot sign off

A change needs somebody to sign it off, and you decide who. An agent or a CI job
can do it alone once you name its GitHub App in the `variance.config.json` at the
root of the repository:

```json
{ "signOff": ["acme-reviewer[bot]"] }
```

The name is the bot's login on GitHub, which for most Apps ends in `[bot]`. The
tick reads the list from the default branch, so a pull request cannot name the bot
that accepts it. A tick by a bot you have not named accepts nothing, and the log
of the tick's job says so. If your copy of the tick workflow tests
`github.event.sender.type`, it skips every bot: take `if` and `permissions` from
[the whole job](#the-whole-job) again.

The bot ticks the box by editing the comment: on the line that holds
`variance-tick`, it changes `- [ ]` to `- [x]` and leaves the rest as it is. Its
App needs write permission on pull requests, and the edit has to use the App's own
token. GitHub starts no workflow for an edit made with `GITHUB_TOKEN`. The check
then runs again and accepts the change in the bot's name.

#### Keep the cache out of your release

One run hands files to a later run through the cache, and GitHub signs nothing in
it. In the
[TanStack compromise](https://tanstack.com/blog/npm-supply-chain-compromise-postmortem),
a fork's code ran in a `pull_request_target` workflow and left an entry in
`main`'s cache scope, the release restored it, and malicious versions of 42
packages went to npm.

[GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching)
now makes `pull_request_target`, `workflow_run` and `issue_comment` runs read-only
in `main`'s scope by default, so a pull request alone cannot do this. Every `push`,
`schedule` or dispatch run on `main` can still save there, and that includes merged code and each dependency and action
those runs execute. The job on this page is one of those runs: on a push to `main`
it runs `npm ci` and your Storybook build, then saves. If one of them is compromised,
a release that restores from the cache runs what it left.

Make four changes in a repository that publishes:

- **Set `cache-mode: none` at the top of the release workflow.**

  ```yaml
  name: release
  cache-mode: none
  ```

  GitHub then refuses every restore and save in that run, including the ones an
  action makes for itself: `actions/setup-node` with `cache: npm`, or
  `mlugg/setup-zig`, which caches the compiler whatever its `use-cache` input says.
  `actions/cache` and the actions built on its toolkit treat a refused restore as
  a cache miss, so the step downloads what it needs. The same setting suits any
  other job that holds a secret or a write token, if it can afford the cold start.
- **Keep the job on this page out of that workflow.** It needs the cache, so it
  runs in a workflow of its own.
- **Never run a pull request's code in a `pull_request_target`, `workflow_run` or
  `issue_comment` run, and never declare `cache-mode: write` or `write-only` on
  one.** These runs have your secrets and can read `main`'s scope, and a declared
  write mode replaces GitHub's read-only default.
- **Keep tokens and credentials out of every cached path.** A pull request from a
  fork restores from `main`'s scope, so whoever opens one can read what is cached
  there.

GitHub.com sets two limits. On GitHub Enterprise Server, check them and
`cache-mode` against your version.

- **`main`'s scope takes saves only from trusted events,** such as `push`,
  `schedule` and `workflow_dispatch`, unless a workflow declares a write mode.
- **A pull request saves into its own scope.** A `pull_request` run saves under
  `refs/pull/<number>/merge`, and only that pull request's later runs restore from
  it, so another pull request and `main` never read what it accepted.

A bad entry can also be a bad baseline store or a suite's cached record, and then
comparisons run against it.
If you suspect one, delete the whole cache, and rotate every token and deploy key
your CI runs could read:

```bash
gh cache delete --all
```

Subjects then report `new` until the next push to `main` records the store.

### Git

The root is tracked, as plain files or through git-LFS. A pull request that
changes a picture gets a red check, and a comment with the pictures and a box
that accepts them. Accepting is a commit. A reviewer ticks the box, or runs the
workflow from the Actions tab on the pull request's branch with **accept**
ticked. Either run accepts every changed subject and pushes the images to the
branch as `github-actions[bot]`. After a tick, the commit message names who
ticked. The images are then in the pull request's diff beside the change that
caused them, and the merge takes them to `main` with the code. Never dispatch it
with **accept** on `main`: that run would push the images to `main` itself.

Here the accepted image is the baseline on the branch. When another pull request
changes the same image on `main`, even in another part of it, git reports a merge
conflict in the file: take `main` in, then accept again.

To set it up, copy the three workflow files of [the whole job](#the-whole-job).
Without [a token of your own](#what-git-needs-from-the-repository), a person
starts the check on each commit that accepts images. In the config, set
`retention` as the whole job does and leave `carry` out. Skip its `.gitignore`
step, since the root stays tracked. In `variance.yml`, use these permissions:

```yaml
permissions:
  contents: write # the commit with the accepted images
  pull-requests: write # the comment
```

and these two steps in place of its checkout and its Variance step. A tick's run
commits by itself, and `commit-baselines` is for the dispatch:

```yaml
- uses: actions/checkout@v7
  with:
    repository: ${{ github.event.pull_request.head.repo.full_name || github.repository }}
    ref: ${{ github.head_ref }} # the branch, not the merge commit; a dispatch is on its branch already
    token: ${{ secrets.VARIANCE_PUSH_TOKEN || github.token }}
- uses: Variance-Authority/action@v1
  with:
    config: variance.config.json
    github-token: ${{ secrets.GITHUB_TOKEN }}
    report-page: true # the report the comment links to, images included
    image-ref-prefix: refs/variance/project # the pictures in the comment
    commit-baselines: "${{ inputs.accept }}"
    exit-zero-on-changes: "${{ github.event_name == 'push' }}"
    tick-to-accept: 'true'
    to-accept: 'check the report, then tick the box below'
```

`contents: write` reaches every step of the job, the install and the build
included, and so does the checkout's token, which stays in the clone for the
action's push: `VARIANCE_PUSH_TOKEN` when it is set, whose push starts
workflows. A pull request from a branch of this repository runs its own code
with both, while a fork's pull request gets no secrets and a read-only token.

To accept by the dispatch alone, leave out `tick-to-accept` and
`variance-tick.yml`, and set `to-accept` to
`'run the **variance** workflow on this branch with **accept** ticked'`.

A tick commits nothing when the branch has a commit newer than the comment.
Tick the box in the comment on the newer commit.

Merging accepts the images the pull request committed, whatever its check said.
A push to `main` compares what `main` renders against them, and names a
difference as a warning rather than failing on it: `main` has no branch to
commit new images to, so the next pull request commits them when its reviewer accepts. It goes
red only where it could not observe a subject.

The approval is the pull-request review you already require. Whether the bot's
push dismisses an earlier approval is a branch rule, set in GitHub rather than
here: turn on *Dismiss stale pull request approvals when new commits are
pushed*, and name the baseline root in `CODEOWNERS` when one team approves
images.

#### What git needs from the repository

- **A check on the commit with the accepted images.** GitHub holds the run for
  a commit pushed with `GITHUB_TOKEN`, and a rule that requires the check blocks
  the merge until somebody with write access presses **Approve workflows to run**
  on the pull request. To have the run start by itself, save a GitHub App token
  or a fine-grained token with `contents: write` as the `VARIANCE_PUSH_TOKEN`
  secret.
- **A branch in this repository.** A pull request from a fork runs with no
  secrets and a read-only token, and a dispatch runs only on a branch of this
  repository. Its baselines are committed by hand.
- **git-lfs in the job, for `lfs`.** The Playwright image has none, so install
  it, and after the checkout run `git lfs install --local --skip-smudge`: an
  installed git-lfs does nothing until git is told to run it, and a commit
  without it stores whole images. Leave LFS objects out of the checkout, which
  `actions/checkout` does unless you set `lfs: true`: the run reads a baseline
  image only for a subject whose document changed, and fetches that one image
  with `git lfs pull`. A checkout that fetches them works too, and downloads
  every baseline on every run. Without git-lfs, the run stops with exit 2, an
  error and not a difference, on the first image it needs. The action runs
  `variance doctor --baselines` before the run, which names the first pointer
  git-lfs cannot fetch here and exits 2, so such a job fails on the checkout
  rather than on the first subject whose document changed. The first
  commit-back carries the root's `.gitattributes` with the images.

### A review service

`remote`, pointed at a [Tribunal](../packages/tribunal/README.md) deployment: a
review service you host, with a database of builds and decisions and a review
page. Every run's report and images are sent there with `variance push`, and a person approves or
rejects each subject on the service's review page. Approving makes that build's
image the baseline in the service, so the next run compares against it. The
service keeps one baseline for each subject, so an approval on one pull request
is what the next run of every other one compares against. Nothing
in git or in the CI cache changes, and neither a tick nor a dispatch accepts
there.

The job is [the whole job](#the-whole-job) without `accept`, its checkbox on the
dispatch, `tick-to-accept` and `variance-tick.yml`, and with one permission and
one step more. Provisioning [the deployment](tribunal-reference.md) prints the
config's `baselines` and `review` blocks and that permission:

```yaml
permissions:
  contents: write # the checkout, and the pictures in the comment
  pull-requests: write # the comment
  id-token: write # the token the service knows this workflow by
```

and in the job's steps:

```yaml
- id: variance
  uses: Variance-Authority/action@v1
  with:
    config: variance.config.json
    github-token: ${{ secrets.GITHUB_TOKEN }}
    report-page: true # the report the comment links to, images included
    image-ref-prefix: refs/variance/project # the pictures in the comment
    to-accept: 'approve or reject each subject on https://variance.example.com, then re-run this check' # your deployment's address
- if: >-
    ${{ !cancelled() && steps.variance.outcome != 'skipped' &&
    (steps.variance.outputs.exit-code == '0' || steps.variance.outputs.exit-code == '1') }}
  env:
    BRANCH: ${{ github.head_ref || github.ref_name }} # untrusted text, so the shell reads it from here
  run: npx --no-install variance push --config variance.config.json --branch "$BRANCH"
```

A run that finds a change fails its step, so the condition is what sends the
builds that need a decision. It names `skipped` because an install that failed
skips the action, and a skipped step's output is null, which GitHub compares
equal to `'0'`.

The service keeps the decisions: who approved which subject and when, each
rejection, and every subject's history across builds. The check does not run
again on its own after a decision. Re-run it, and the pull request goes green
once every change in it is approved. A pull request from a fork runs with no
secrets and no token of its own, so it can neither read the baselines nor send a
run: its check is red with exit `2` whatever it changed.

## After the first accepted change

The check has gone red once and green once. These four tasks come after that. The
workflows shown keep baselines in the CI cache, as [the whole job](#the-whole-job)
does. Where [git](#git) or [a review service](#a-review-service) needs something
else, the task says so.

### Make the check required

Start with a check that reports and blocks nobody. If yours already goes red only
when somebody changed a picture, go straight to the branch rule, step 2 below.
Otherwise add one input to the action's step in `variance.yml`:

```yaml
exit-zero-on-changes: 'true'
```

A pull request that changes a picture still gets the comment, the pictures, the
report and the box, and the check passes with a warning. A subject the run could
not observe [still fails it](gates.md#the-gate).

Read the comments for a while. When a comment shows a picture that the pull
request did not change, find [what differs between the runs](flakiness.md) before
you go on. Once every picture shown is one somebody changed:

1. Merge a pull request that deletes the input. A changed picture now fails the
   check.
2. In the repository's settings, open the branch rule or ruleset for `main`, turn
   on *Require status checks to pass*, and add `variance`. That is the job's name,
   and GitHub offers it once the job has passed within the last seven days.

To stop blocking for a while, add the input again. The rule can stay as it is.

The [git](#git) job already has this input, with an expression that keeps a push to
`main` from failing. There, change the value to `'true'`, and in step 1 put the
expression back instead of deleting the input.

**Before you require the check, decide what happens to pull requests from forks.**
Their runs have a read-only token and no secrets:

- **The CI cache.** There is no box, so a changed picture cannot be accepted before
  the merge, and the required check stays red. A fork that changes no picture
  passes.
- **Git.** Somebody commits the new baselines by hand.
- **A review service.** The run cannot read the baselines, so every pull request
  from a fork is red, and the input above does not help. Do not require the check
  if you merge pull requests from forks.

### Check two projects

One config is one project: its own subjects, baselines, comment and box. For a
second Storybook or a second app, copy the config, `retention` and `baselines`
included, into the second app's own directory. Then give the copy a `project` name
of its own and point it at the second app. Without `carry`, the copy's accepted
baselines are not kept for the next run.

Do not put the two configs in one directory. A relative `baselines.root` starts from
the config's directory and does not include the project name, so both projects
would write to one folder, and a subject they both name would get the wrong
baseline. An absolute `baselines.root` must differ between the two for the same
reason.

Leave the first config's name and place as they are: the cache keeps
baselines under that name and path, and after a change to either, every subject is
`new` until `main` records it again.

Then give the second config a job of its own in `variance.yml`. Copy the `variance`
job, paste it below the first under a new name, and change three things:

```yaml
  variance-admin: # 1. its own name
    if: github.event_name != 'merge_group'
    concurrency:
      group: variance-admin-${{ github.ref }} # 2. its own group, or one job cancels the other
      cancel-in-progress: "${{ github.event_name == 'pull_request' }}"
```

and, in the copied job's steps, 3. the build and the config it reads:

```yaml
      - run: npm run build-storybook --workspace apps/admin
      - uses: Variance-Authority/action@v1
        with:
          config: apps/admin/variance.config.json
```

Every other line of the action's step stays as copied. A pull request gets one
comment for each project, and a tick accepts only the project in its comment. The
other two workflows stay as they are. If the check is required, add
`variance-admin` to the branch rule beside `variance`.

With [a review service](#a-review-service), give `variance push` the second config
as well. With [git](#git), both jobs of one dispatch push to the same branch, so
when both projects changed, GitHub refuses the later push and that job fails.
Dispatch the workflow again to accept the second project.

### Upgrade the CLI or the browser

Upgrade every `@variance-authority/*` package together, or Playwright, in a pull
request that changes nothing else. The action needs no upgrade: `@v1` follows its
releases. A new browser can draw the same page a little differently. The run
compares each subject with the baseline the old version painted, and names what
is different, such as the browser version, as the cause of each change it finds. An
upgrade of the CLI that alters nothing about how pages are painted names nothing.

Review that pull request as you would any other, then tick the box in each
project's comment. If nothing changed there is no box and the check is green.
Either way, merge it: if the upgrade altered how pages are painted, the push to
`main` records every baseline again, the unchanged ones included.

With baselines in [git](#git), dispatch the workflow with **accept** ticked on the
pull request's branch instead, even when the check is green. With
[a review service](#a-review-service), approve the changes on its review page and
rerun the check.

Pull requests that were open before the merge keep the result they have:

- **The next push** compares with the new version, because GitHub tests the pull
  request merged into `main`. The [git](#git) job checks out the branch itself, so
  there the old version stays until you update the branch from `main`.
- **A rerun of an old run** uses the old commit and so the old version, and can go
  red on what the upgrade changed. Push, or update the branch, instead.
- **A pull request that already accepted a change** compares with the baselines
  it accepted under the old version. It can go red on its next push, with the
  upgrade named as the cause, and is ticked again.

### Remove it

These steps remove everything, the [coverage review](review-coverage.md) included:
it uses the same packages, config and cache. Remove the required checks first.
While a rule waits for a check that no workflow reports, nothing merges.

1. In the branch rule or ruleset for `main`, delete `variance`, the job of any
   other project, and the coverage review's `review` from the required checks.
2. Merge a pull request that deletes what you added to the repository:
   - `variance.yml`, `variance-tick.yml` and `variance-images.yml`, and the
     coverage review's workflow with its badge in your README;
   - each `variance.config.json`, and any collector module it names;
   - the `@variance-authority/*` packages, and the calls and plugins your tests
     import from them;
   - the baselines, if they are committed. When `baselines.root` is a folder of
     their own, delete that folder. When it holds anything else, as a root of `.`
     does, delete only the images your `path` template names and the `.json` file
     beside each. In that root's `.gitattributes`, delete only the lines for
     baseline images, and delete the file only if no other line is left;
   - the `.variance` lines in `.gitignore`;
   - [the agent skills](agent-cli.md) and the `.mcp.json` entry, if you added them.
3. Update the open pull requests from `main`, since a run of the old workflow saves
   its cache again. Then delete what the runs left on GitHub. The first command
   deletes the pictures and anything a [share](sharing.md) stored in the
   repository, and the second up to 1000 of the cached baselines and records. Run the
   second until it deletes nothing more:

   ```bash
   git ls-remote origin 'refs/variance/*' | cut -f2 | xargs git push origin --delete
   ```

   ```bash
   gh cache list --key variance- --limit 1000 --json id --jq '.[].id' | xargs -n1 gh cache delete
   ```

   If you turned the coverage badge on, delete its ref too, with your default branch
   in place of `main`:

   ```bash
   git push origin --delete refs/badge/main
   ```

4. Delete the `VARIANCE_PUSH_TOKEN` secret, if you made one, and revoke the token.
5. On each machine, delete `.variance/` and [the cache](cache.md), which is
   `node_modules/.cache/variance-authority` unless you moved it.

Report pages expire with your artifact retention period, and comments stay on
their pull requests. Committed images stay in the git history, and in LFS storage
if you used it. A [review service](#a-review-service) is a deployment of its own, and
removing the check leaves it running.

## What does not belong in the tracked root

A durable store is also a render cache, keyed by the digest of the document that
produced the image. That cache is regenerable, it grows with every edit, and it
lands under the baseline root by default:

```
baselines/v1-6c1f…/by-document/v1-a04e….png
```

Commit that cache and the repository grows by a render on every edit, so `npx
variance run` points it at `<cache>/renders` in [your cache](cache.md) and
leaves the configured root with baselines and nothing else. The
[Playwright fixture](../packages/playwright-test), its `createVariance` and
`observe` helpers, and the [Vitest plugin](../packages/vitest-browser) point the
stores they open at the same directory. `cacheRoot` in the root
`variance.config.json` moves it with the rest of the cache.
Building a store yourself, `createDurableStore` and `createLfsStore` both take
`cacheRoot`, and both default it to the baseline root — pass a path outside the
work tree. `renderCacheIn(cache)` from `@variance-authority/store/durable`
returns the `renders` directory inside a cache, and `sweepRenderCache` applies
the bound below to it.

### The cache prunes itself

By default [the cache](cache.md) is inside the checkout under
`node_modules/.cache/variance-authority`; a clean install or ignored-file
cleanup can remove it. Every edit to a document mints a new key — a run against
a changed file never requests the previous document's image again — so left
alone the directory grows.

Every run sweeps it, and prints what is left:

```
renders: 214.6 MiB cached in <cache>/renders, freed 91.2 MiB
```

The test-runner integrations sweep it by the same rules and print nothing: the
Playwright fixture once in each worker, when its store tears down or a
`createVariance` session closes, whichever comes first, and the Vitest plugin
when the run closes.

An entry survives on two conditions. It must have been requested in the last
fortnight — a hit refreshes its timestamp, so this is time since something
wanted the image and not time since it was painted — and what is left is cut
oldest-first to 512 MiB across the whole cache. `variance doctor` prints the same
size on demand, split by the renderer identity that painted each part, so a
browser you upgraded away from shows up as the entries it left behind.

The sweep runs on every run, not only the runs that fill the cache. A run
against a `remote` store, or one with `"retention": "ephemeral"`, writes nothing
here and refreshes nothing, so once you stop rendering locally the whole cache
ages out over a fortnight and the directory goes with it.

Nothing here touches baselines: the sweep walks the cache root only. Deleting
the whole directory costs you renders and nothing else.

A run also checks the rest of the cache, at most once a day, by the rules
[the cache](cache.md#what-is-removed-and-when) page lists.

### The records, if the diffs are the problem

An image and its record can be kept in separate places, which is what you use
when the records are the thing putting noise in your diffs.

Every baseline is an image and a `.json` record of how it was painted: the
document digest, the identity, the fonts that did not resolve, the regions
something was inspected in. The image changes when a pixel changes. The record
changes whenever the *document* changes — a class name, a build id, a font that
resolved somewhere else — so a record committed beside its image puts a tracked
diff on every edit you make, including the ones that moved nothing.

Point the records somewhere version control is not looking, and that stops. An
excerpt — the `baselines` key again, with the rest of `variance.config.json`
unchanged:

```jsonc
"baselines": {
  "kind": "directory",
  "root": "baselines",
  "records": ".variance/records"  // ignored, or restored from the CI cache
}
```

The images stay where `path` puts them, and each record goes to the same path
under `records`. If a change did not update an image,
it now updates no file under version control.

What you are taking on is a second location to keep. Both halves are still
written and both are still read, so a run that finds an image whose record is
gone stops and tells you which file it looked for — it does not quietly decide
the subject is new and record whatever this build painted. Restore the records
with the same mechanism you restore any cache with, or leave the key unset and
let them travel with the images.

## Switching

A baseline written under one placement is not portable to another — the paths
differ, and `remote` has no paths at all. What is portable is the verdict: every
placement answers the same comparison the same way, so moving changes where the
bytes live and nothing about what a run reports.

After switching to an empty store, run the suite on a commit you trust.
[Review and approve the candidates](start.md#run-the-first-review-loop),
then rerun against the new store. Without approval they remain `new`.
When you change `baselines.path`, check which old files no planned subject
uses. Commit any baseline renames with the corresponding code.

A root written before `baselines.path` existed is the one exception. A run
still finds a baseline kept under a directory per renderer identity, such as
`v1-6c1f…/primary.png`, whether that directory sat at the root or beside the
declaring file, and compares against it, unchanged or changed as the pixels say, with the move from
the old path to the new one named as the cause. `variance accept` writes the
template's path and deletes the old pair, so the pull request shows each one as
a rename. A config that still sets `baselines.layout` is refused with the path
that comes closest: for `"beside"` that is
`{dir}/__baselines__/{file}/{name}-{engine}`, and for `"flat"` the default.

---

**Further:** [what each level of adoption buys](flows.md) ·
[`@variance-authority/store`](../packages/store/README.md) for the two
file-backed stores · [how evidence decides a verdict](reasoning.md).
