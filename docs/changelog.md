# Why a baseline is what it is

An approved image records what the interface should look like. It says little
about the change you approved to get there, so the explanation is written down
beside it and `npx variance changelog` reads it back later. Start here if you
own baseline updates and somebody will eventually ask why an image looks the way
it does.

New here? Start with [your first run](start.md).

```bash
npm install --save-dev @variance-authority/cli
npx variance changelog --limit 20
```

Keep approvals reviewable by committing the baseline update separately.
Store the reason with the images so someone reading the commit can tell
which change you approved.

That gap does not last. On the day it lands, the report is one click away and
the reviewer is still in the tab. A month later the CI job has expired, the
report with it, and the only surviving evidence is a commit called
`chore(variance): regenerate baselines` touching four hundred files.

> Why does this card have 20px of padding? Because someone approved it. Why did
> they approve it? Nobody can say, and the eleventh 2px approval is being
> reviewed right now.

So the explanation is written into the thing that outlives the run, next to the
baseline it explains, and it can be read back.

## Two homes, because there are two kinds of baseline

Where the explanation goes is decided by where the baselines went, and neither
choice is configurable separately — a record kept somewhere other than beside its
baseline is a record that survives the baseline being replaced.

| Baselines live in | The explanation lives in | Read back with |
|---|---|---|
| the repository, plain or git-LFS | the commit message that came with them | `npx variance changelog` |
| the [review service](https://variance-authority.dev/reference/packages/tribunal) | its own append-only table | `npx variance changelog`, [with the share token](#reading-it-back-from-your-machine) |

Retention is the config key `"retention"`, and it has two values: `durable`
compares against an image an earlier run stored, and `ephemeral` renders both
sides inside one run and keeps neither. Under `ephemeral` there are no
baselines, so there is nothing to explain, and both surfaces say so in a
sentence rather than answering with an empty list. [Where baselines
live](placement.md) covers the choice.

## In a repository: the commit message

Start with a [reviewed CLI report](start.md#run-the-first-review-loop)
that names its run and commit. Use the id you reviewed and a fresh path
for the message.

```bash
npm exec -- variance accept story:checkout--empty --message-file .variance/checkout-approval.txt
```

Check for `[accepted] story:checkout--empty` and a new message file. Read
the file and check the accepted ids. If no subject was accepted or the
report lacks a run id, the CLI explains why it wrote no message. Stop
there. A file from an earlier approval would describe a different run.

Stage only the approved baseline files. Check the staged diff before using
`git commit -F .variance/checkout-approval.txt`. The CLI leaves the commit
to your workflow.


The file has two audiences and satisfies them separately. The prose is for
whoever scrolls `git log`. Below it, the trailers make up a versioned,
base64url-encoded record for a parser — the run, the commit it compared, the
intent, and one entry per change. A change is grouped the way review groups it,
so a token edit that reached forty **subjects** — one subject being a named UI
state you asked for and can ask for again, under a stable id such as
`story:checkout--empty` — can appear in one entry. The example below
shows a separate approval by shape.

```
chore(variance): regenerate baselines

tighten the card

v1:2c4f9a1e0b7d3856a91c4e2f8b06d735 Card src/Card.tsx 11/14
drift --va-space-3 12px -> 20px over 11 approvals

run 4242 @ 9f8e7d6c5b4a --shape

Variance-Run: v1 eyJjaGFuZ2Vsb2dWZXJzaW9uIjoxLCJydW4iOiI0MjQyIiw…
Variance-Change: v1 eyJmaW5nZXJwcmludCI6InYxOjJjNGY5YTFlMGI3ZDM4…
```

The block lists the operator's line if one was written, one line per change,
one line per **drift** — a design token and the two values it changed between,
summed over every approval that changed it — and one line for the run.

**A change line leads with the fingerprint** because that string is the argument
`accept --shape` takes. A **shape** is a fingerprint computed from the diff
itself; it identifies one category of visual difference so the same difference
can be matched across subjects. `accept --shape` selects subjects where it
accounts for the whole recorded change; eligibility and readable candidates
still decide what is written. The accepted result names what was promoted. The
line is something to copy, not
something to read and then translate. After it comes where the change was — the
component, and the file if the run could attribute one — and then `11/14`:
promoted in eleven of the fourteen subjects the shape reached. A bare `11`
means the shape covered exactly those. An entry is marked ` collateral`
when it names a component that is [not one of the run's
causes](attribution.md); an entry with no component has no mark. The prose
names the first twenty changes; past that it says how many more are in the
trailers, which record all of them.

**The run line is last and always present.** `--shape`, `--subject` and `--all`
are different amounts of review, and the run line names which one this update
was. The reader prints the same four facts in the same order.

```bash
npx variance changelog --component Card --limit 50
```

```
a1b2c3d4e5f6  2026-08-21T10:14:02+10:00  run 4242 @ 9f8e7d6c5b4a --shape
  tighten the card
  v1:2c4f9a1e0b7d3856a91c4e2f8b06d735 Card src/Card.tsx 11/14
  drift: --va-space-3 12px -> 20px across 11 approved change(s)
```

The reading is over the whole message rather than a trailer block at the end, so
a squash merge that folds three commits into one still yields three records
instead of none.

The `drift` line is rendered from the record rather than stored in it, so a
later release can reword it without rewriting history.

**A partial promotion is the finding.** A shape that reached fourteen subjects
and was promoted in eleven means three were left changed — either the promotion
was partial or the shape is not what somebody thought it was. Both are worth
knowing long after the run that produced them.

## What a record says, and what it deliberately does not

A record is written once and read for as long as the baseline exists. Three
things are kept out of it.

**No measurement bound to the machine that took it.** A changed-pixel count is a
number two readers will compare, and one of them will be wrong: it measures
displacement rather than magnitude, and it varies with the renderer, the device
scale factor and the crop. What is kept instead is the region — where the change
was, which is stable and answers the question the number was standing in for.

**No rendered prose.** Drift is stored as a token and two values, not as the
sentence a report wrote about it. A sentence frozen into a commit message is a
sentence that can never be reworded, and every release afterwards inherits the
phrasing of the one that shipped first.

**Nothing derivable.** There is no accepted-subject total, because the entries
and the unshaped count already add up to it. Two numbers that can disagree
leave a reader deciding which one is the record.

The version prefix is `v1`, and it goes up only if an existing field changes
meaning. Adding a field does not need it: a reader keeps keys it does not
recognise and writes them back, so a repository shared by two versions of this
tool does not lose whichever half the older one did not understand.

## In the review service: a row per approval

Approval there is per subject: a reviewer clicks through the build's docket —
its list of causes, one entry per component — rather than running one command
over a report. A row is written the moment a subject is approved, and shapes are
grouped **when somebody reads**, so a change approved across three sessions
still reads as one change.

Each row keeps its own copy of what it needs. Builds expire, and the
explanation of a baseline has to last as long as the baseline does, so the
changelog is excluded from retention sweeps and the database refuses `UPDATE`
and `DELETE` on it.

Nothing is written for a **rejection**. It is a decision, and it is recorded as
one, but no baseline changed — and a changelog with rejections in it answers
*why does this baseline look like this* with entries about baselines that are
not there. The decision history keeps rejections, and
[`ask decisions`](#reading-it-back-from-your-machine) reads it.

### Reading it back from your machine

When your `baselines` are `remote` — kept in the review service rather than in
the repository — `npx variance changelog` reads this table from the deployment
instead of running `git log`. The deployment has three tokens: CI uploads with
the **ingest token**, a reviewer decides with the **review token**, and your
machine reads with the **share token**, which reads what review settled and
cannot approve or reject anything. Whoever runs the
[Tribunal](../packages/tribunal) deployment sets the share token and gives it to
you, and [sharing](sharing.md#a-tribunal-deployment) covers where it is set.

Your `variance.config.json` already names the deployment's address in
`baselines.endpoint`. Add a `share` whose `endpoint` is that address followed by
`/share`, with its token in an environment variable and never as a literal in a
committed file:

```json
{
  "baselines": {
    "kind": "remote",
    "endpoint": "https://variance.example.com",
    "token": { "env": "VARIANCE_BASELINES_TOKEN" }
  },
  "share": {
    "kind": "http",
    "endpoint": "https://variance.example.com/share",
    "token": { "env": "VARIANCE_SHARE_TOKEN" }
  }
}
```

The command sends `GET /review/changelog` to `baselines.endpoint`, with the
share token. It uses the `share` declaration only for that token, and only when
its `endpoint` is under `baselines.endpoint`; otherwise it prints the `share`
to declare. The baselines token is for reading and storing images, and the
changelog never sends it.

```bash
npx variance changelog --component Card --since 2026-08-01T00:00:00Z
```

```
v1:2c4f9a1e0b7d3856a91c4e2f8b06d735 Card src/Card.tsx 11  2026-08-21T10:14:02.000Z  builds ci-4242  by reviewer
  tighten the card
  note: the border was the point

note: read from https://variance.example.com, which recorded these approvals when a reviewer made them
```

Each change prints its [shape](#in-a-repository-the-commit-message) — the
fingerprint that groups one change across many subjects — the component and its
file, how many subjects it approved, when, in which builds and by whom, then the intent and the note the
reviewer wrote. `--component` and `--subject` narrow it as they do on a
repository, and `--limit` caps how many approvals are read rather than commits. `--since` takes an instant rather than a revision, because the
deployment records when a subject was approved, not at which commit.

`GET /review/changelog` answers the share token and the review token. It
refuses the ingest token with a 403, because a build log is not a reader of
reviews.

**The rejections are in the decision history.** `npx variance ask decisions`
reads it with the same share token, and `--subject` or `--build` narrows it.
Every row keeps the note the reviewer left, so a rejection says why:

```bash
npx variance ask decisions --subject story:checkout--empty
```

```
https://variance.example.com: 2 decisions on story:checkout--empty, newest first.

  2026-08-21T10:14:02.000Z  approved  story:checkout--empty  ci-4242  reviewer  "padding is intended"
  2026-08-21T09:50:11.000Z  rejected  story:checkout--empty  ci-4242  reviewer  "the padding doubled on mobile"  (replaced)
```

A decision a later one on the same build and subject replaced is marked
`(replaced)`, so the first row for a pair is the one that stands. An agent asks
the same question through the `variance_decisions` tool of
[`variance serve`](../packages/mcp).

## Two rules worth knowing before you trust an answer

**An absent answer never reads as a good one.** git missing, a directory that is
not a repository, a revision that does not resolve: each of those produces no
commits, and none of them means *no baseline has ever been explained*. Every one
is a refusal with a sentence naming what could not be asked. Confusing the two
sends an operator hunting a bug in the writer.

**A bounded reading says what bounded it.** CI checks out at depth 1, so a
reading there can see one commit and no further; `--limit` stops at a count that
is not the end of the history. Both come back as a `note:` alongside the results,
because a window presented as a total is the more expensive error.

## What this is not

It is not the [record across runs](history.md). That answers *how often*, *has
this happened before* and *how far has this drifted* by accumulating rows from
every run, and it needs a service. This answers *why is this baseline what it is*
from evidence stored beside the baseline itself, and in a repository it needs
nothing but `git`.

They meet at the same rule — only approved changes count — and they are the two
halves of the same complaint: no single review ever sees the total.

---

**Further:** [`@variance-authority/cli`](https://variance-authority.dev/reference/packages/cli)
for the command and its refusals ·
[Tribunal reference](tribunal-reference.md#the-changelog)
for the route and the table ·
[`history.md`](history.md) for what accumulates across runs ·
[`flows.md`](flows.md) for where baseline updates sit in the adoption ladder.
