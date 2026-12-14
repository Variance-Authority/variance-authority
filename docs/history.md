# Keep a history of what a run changed

Use a history service to measure changes that accumulate over several
approvals. The service stores observations from successive runs. Save a
separate copy of each report you want to read later.

[Configure the service](#start-the-service-and-point-your-config-at-it) before
you start collecting history. If you have a report from a run with history,
[check how far a token has drifted](#how-far-a-token-has-drifted).

One run compares a **subject** — one named UI state you asked for and can ask
for again, identified by a stable id like `story:checkout--empty` — against its
own baseline. A comparison between two things cannot see a quantity that only a
sum produces:

> A button gains 2px. Eleven times. Each one approved by somebody who looked at
> one diff and correctly decided it was fine. Nobody ever sees the 22px.

No threshold catches that, because a tool that sees one run at a time keeps no
sum. Neither does a sharper differ, a better mask or a stricter reviewer — each
of the eleven decisions was right.

A record across runs answers three more questions of the same shape:

- How often does a component actually change?
- Did a flake start today, or has it been happening all month?
- Where has a component started appearing?

That record needs somewhere to live.

## What it is, and what it is not

The record lives in **a service you run**, in your own infrastructure: a
process, a port, a database file and a token you set. No instance is shared
between operators, and everything it stores was produced by your own runs.

It is **not a file in your repository**. A committed record is derived state
under human merge resolution, and the hashes of a merge commit are neither
branch's, so it describes a state that no longer exists by the time it lands. In
the store there is nothing to merge: two branches observing different hashes for
one key are two rows, and the query selects the lineage.

It stores **no pixels**, ever. A 1px edit to a spacing token produces 4949
changed pixels, because the count is dominated by how much page sits below the
edit — a pixel count measures *displacement* rather than magnitude, and it is
machine-bound as well. A content hash has neither problem.

## Start the service and point your config at it

Use a writable directory, Node 22.15 or later, and an existing
[CLI project](start-cli.md) with durable baselines. Open two terminals on
the same machine. Before starting either process, use your secret manager to set
`VARIANCE_HISTORY_TOKEN` to the same random secret in both environments.
Use at least 16 characters. Keep the value out of the config and logs.

Install and start the service in one terminal.

```bash
npm install @variance-authority/server
npm exec -- variance-authority-server
```

Check that the startup message lists `http://127.0.0.1:7788` and the
database path. Leave the service running. `VARIANCE_HISTORY_DB` chooses the
database file — `variance-history.db` in the working directory by default —
`VARIANCE_HISTORY_PORT` the port (`7788`), and `VARIANCE_HISTORY_HOST` the
interface it binds (`127.0.0.1`).

In the second terminal, [check the connection with a churn query](../packages/server/README.md#check-that-it-is-up).
On a fresh database, `runs` and `changedRuns` are both zero.

Open the project's
[`variance.config.json`](start-cli.md). Point `history` at the address the
service printed.

```json
{
  "project": "shop",
  "history": {
    "endpoint": "http://127.0.0.1:7788",
    "token": { "env": "VARIANCE_HISTORY_TOKEN" }
  }
}
```

Merge those keys into the existing configuration. Keep the same project
name on every run. `shop` is the example here. The `env` object reads
the service credential from the client process. A literal string would
send that string unchanged.

Give each run a unique id and the commit it captures. In a clean local
checkout, replace `local-1` with a new id for each run:

```bash
npm exec -- variance run --config variance.config.json --run local-1 --commit "$(git rev-parse HEAD)"
```

Check the run for warnings about the history service. For GitHub Actions,
GitLab CI and Bitbucket Pipelines the CLI can read the id and commit as
a pair from the job. Without a pair it records nothing.

To record an approval, use a new or changed id from this report that
you have [reviewed](start.md#run-the-first-review-loop). For example,
if the report shows the intended empty checkout, run the following
in the second terminal.

```bash
npm exec -- variance accept checkout/empty
```

Look for `[accepted] checkout/empty` and `recorded 1 acceptance(s) in the history record`.
The configured baseline store holds the approved image. The history database
in the first terminal holds the approval for `shop` and `local-1`. A
`history:` warning can mean the image was saved without a matching history
entry. Check the service and the run id before relying on drift totals.

The history API counts approved changes in [churn](../packages/server/README.md#write-a-run-and-read-it-back).
It has no HTTP route to read an individual approval. If your review service
recorded the decision and you configured `review` and a matching `share` token,
use [`variance ask decisions --subject checkout/empty`](changelog.md#reading-it-back-from-your-machine).

## What a run writes

| | when | roughly |
|---|---|---|
| The run itself | when the configured service receives a run with an id and commit, even if nothing changed | one row |
| A component hash | when it changes | one row per subject, component, band (`structure`, `style` or `geometry`) and profile |
| A resolved token | when the run resolves one unambiguous value for that token | one row per token |
| An instability | every time a subject fails to read the same way twice | one row per named cause |

**Quiet runs are recorded.** Churn is a fraction, and a store that only hears
from runs in which something changed has no denominator — it would report
"changed in 4 of 4 runs" for a component that changed in 4 of 40.

The CLI skips conflicting values for the same token. It only looks up
drift when the value changes. The number of rows therefore depends on
the evidence available, even on runs with no component changes.

## What you get back

The run queries the history service, and the answers travel **in the report** —
the file a run writes when it finishes, at the path the `report` key in
`variance.config.json` names. The summary, the pull-request comment and an agent
over MCP all read that one file, hours apart, none of them connected to your
service.

### How far a token has drifted

With the saved report at the path your project config names, run
`npm exec -- variance ask summary` and look for `DRIFT:`. The report uses
[recorded history](#start-the-service-and-point-your-config-at-it) from the
30 days before the run. It covers changes approved through `variance accept`
for up to ten tokens whose resolved values changed in that run. A missing
entry cannot rule out drift.

Compare the total with the largest single step. For example, if
`--va-space-3` increases from 12px to 20px in eight approved changes of
1px each, the token value has increased by 8px across those reviews.

If you committed the approval message or approved in the review service,
look up the [baseline changes](changelog.md#two-homes-because-there-are-two-kinds-of-baseline) for your component. Replace `Card` with its name.

```bash
npm exec -- variance changelog --component Card --limit 50
```

Use deployment records to identify which commits shipped. Check
the released app to confirm what users saw.

### How often a component changes

Printed under the regions it qualifies — the changed areas within a subject —
in `variance_describe`, [the MCP tool](locate.md) that reports what changed
inside one subject:

```
HOW OFTEN THESE COMPONENTS CHANGE:
  `Button` caused an approved change in 11 of 40 run(s) (28%): structure 4/40
  across every tier, style 9/40 under chromium; last on 2026-08-09
```

`across every tier` is the counting rule, not decoration: a structural change
reads the same under every capture setup a run used, so its rate counts all of
them, while `style` and `geometry` rates name one profile, because one value
observed under two engines is two different observations rather than two
sightings of one edit.

Only components a run named as a **cause** are counted: a component whose
geometry moved while its own structure and style stayed the same was displaced
by an edit somewhere else, and counting displacement would report the widest
container in your application as the thing that changes in every run.

### Whether a flake is new

Reading one subject twice puts a floor under its flakiness and can never put a
ceiling on it. The record supplies the rest: how long the subject has been
reading differently from itself, and how many runs have happened since the
last time it did. [Has this happened
before](flakiness.md#has-this-happened-before) covers the questions and the
answers.

## Two rules worth knowing before you trust a number

**Only approved changes count.** A rejected change was caught; counting it would
describe your review process rather than your product. A run cannot observe
whether anybody approved, so it writes every row unapproved and `variance
accept` records the approval separately — one row per `(subject, run)`, which is
exactly the decision a reviewer makes. Until a subject is accepted, its change
is counted as rejected.

**An absent answer never reads as a good one.** With no store configured, every
history question answers with the sentence *nobody is keeping a record* — never
an empty result, because an agent that is handed an empty churn figure
concludes the product is stable when the truth is that the question was never
asked. The same rule applies one level in: a service you cannot call is a warning
naming what was lost, not a zero.

## What it costs to run

It costs one process, one SQLite file, one port, on Node 22 or newer. The
shipped backend is `node:sqlite`, so there is no native build to install and
nothing to compile.

Concurrent CI jobs serialize their writes through that one process. Storage sits
behind an interface, so another engine can replace it without changing the
client, the arithmetic, or what a row means; a Cloudflare D1 implementation
ships in
[`@variance-authority/tribunal`](https://variance-authority.dev/reference/packages/tribunal).

Everything is append-only, enforced by the database rather than by the code
above it. An `UPDATE` or a `DELETE` aborts with a sentence saying why: a
rewritten row changes a number somebody already read, and a deleted one turns a
flake that was fixed into a flake that never happened.

---

**Further:** [Tell a flake from a change](flakiness.md) for what the record adds
to an unstable subject · [Why a baseline is what it is](changelog.md) for the
evidence kept beside one · [Run it in CI](flows.md#level-5--history-recurrence-and-drift-across-runs)
for where the history service sits among the other things you can stand up.
