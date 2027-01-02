<p align="center"><img src="https://variance-authority.dev/mark.svg" alt="Variance Authority mark" width="72"></p>

# @variance-authority/report

> The shape a Variance Authority run leaves behind, so a person, a pull request and an agent read one format.

Part of [Variance Authority](https://variance-authority.dev).
Point your coding agent at [`llms.txt`](https://variance-authority.dev/llms.txt).

## What this is for

A run compares a list of **subjects** — a subject is one named UI state you
asked for and can ask for again, such as a component story or a route at a fixed
viewport — and produces its answers in memory. Then the process ends. The file
this package describes is how those answers survive it: written by the run on a
pinned CI machine, read back on your laptop, in a pull request comment, or by an
agent asked to fix what moved.

That file is a `RunReport`. This package gives you its TypeScript types, a reader
that validates rather than casts, and three derivations that turn a list of
changed screenshots into something you can act on:

- **`clusterChanges`** groups the run's changes by the shape that caused them, so
  a token edit landing in forty stories is one decision instead of forty.
- **`adjudicateRun`** checks the run against what you said you were changing, and
  reports the edit that silently did not take.
- **`changelogOf`** folds what a reviewer accepted into a record of *why* a
  baseline is what it is, ready to go into the commit message that lands it.

This package compares nothing itself. It starts no browser and has no renderer and no
baseline store. Something else produces a `RunReport` — the `variance` CLI does,
and so can your own runner — and this reads it.

## Requirements

- Node 22 or newer.
- ESM only. This package is `"type": "module"` and ships no CommonJS build.
- No peer dependencies, and no browser. The root entrypoint is plain data
  handling; only `@variance-authority/report/file` touches a disk.

## Install

```bash
npm install --save-dev @variance-authority/report @variance-authority/cli
```

Use `npm exec -- variance run` with an existing collector and configuration
to produce the report these examples read.

## Turn a run into a review plan

`variance run` writes its report to `.variance/report.json` unless your
`variance.config.json` names another path. This reads that file and prints what
one reviewer actually has to decide:

```ts
// review-plan.ts — node --experimental-strip-types review-plan.ts
import { clusterChanges, describeClustering } from '@variance-authority/report';
import { readRunReport } from '@variance-authority/report/file';

const report = await readRunReport('.variance/report.json');
const changed = report.observations.filter(
  (observation) => observation.verdict === 'changed',
).length;
const clustering = clusterChanges(report.observations);

console.log(describeClustering(clustering, changed));

for (const change of clustering.changes) {
  const where = change.component ?? change.fingerprint;
  console.log(
    `${where}: ${change.subjects.length} subject(s) touched, ` +
      `${change.settles.length} settled by one decision`,
  );
  // `settles` names subjects where this shape is the *whole* difference and
  // `accept` would take it. `refused` names those it would refuse, `mixed` those
  // where something else also moved, and `cut` those whose region list the run
  // cut short. Acceptance still reads each candidate before writing it.
  if (change.settles.length > 0) {
    console.log(`  variance accept --shape ${change.fingerprint}`);
  }
}

for (const subject of clustering.ungrouped) {
  console.log(`${subject}: changed with no shape to group it by`);
}
```

Each **change** in `clustering.changes` is one fingerprint — a digest of the
shape of the difference, stamped on every region of the diff and built from the
changed pixels alone: the region cropped to its box, resampled onto a fixed
grid, with its aspect and size bucketed beside it. The component is not part of
it, so the same-looking change in `Avatar` and in `Badge` is one change. An
`accept --shape` selection can include both; the command's accepted results
name which candidates were actually promoted. `change.component` names the first
component a region in the change was attributed to. `ungrouped` lists subjects
that changed and produced no fingerprint at all; they are never folded into a
catch-all.

### What you get

For a run where a brand accent changed `Button` in two stories and on the
checkout route, and spacing moved `Card` on that same route:

```
3 subject(s) changed, and they are 2 distinct change(s) — 1 of which can be decided in one action
Button: 3 subject(s) touched, 2 settled by one decision
  variance accept --shape v1:9f2c41ab8d0e5573
Card: 1 subject(s) touched, 0 settled by one decision
```

`variance accept` uses the images that run already produced; it never
re-renders. It takes subject ids, `--all`, or `--shape <fingerprint>` as printed
above. Shape selection refuses by name a subject with another change, which is
why the checkout route is in `subjects` and not in `settles`. It also refuses a
subject whose two readings disagreed, one that did not reproduce when rendered
by itself, and one the run kept no image or record of: those are in `refused`.
An unreadable candidate can still prevent a write. Read the
accepted and refused results after [reviewing the selection](https://variance-authority.dev/docs/ignores#accepting-a-shape-instead-of-silencing-it).

`promotionOf(observation)` is the same rule as a function, for a caller that has
to answer what accepting a subject would do without promoting it. Pass
`'pull-request'` as the second argument where a pull request keeps what it
accepted instead of moving the baseline: a difference a rule absorbed is then
`settled-by-rule`, and an unchanged subject is never re-stamped. A subject
painted under another identity whose pixels changed is a change like any other:
`--all --include-changed` can select it, and its `because` names what moved. An eligible subject
whose pixels did not change can be re-stamped under the run's identity without
recording a change.

## The shape

A `RunReport` is one JSON value: run metadata plus one `ObservationRecord` per
subject. Abridged to the fields most reports use:

```json
{
  "runVersion": 1,
  "at": "2026-08-27T10:00:00.000Z",
  "identity": {
    "renderer": "playwright-chromium@1.49.0",
    "engine": "chromium@131",
    "platform": "linux-x64",
    "deviceScaleFactor": 1,
    "fonts": ["Inter"]
  },
  "retention": "durable",
  "run": { "id": "ci-4821", "commit": "a1b2c3d" },
  "observations": [
    {
      "subject": "component:Button/primary",
      "verdict": "changed",
      "because": "180 pixels differ inside the label",
      "changedPixels": 180,
      "regions": [
        {
          "x": 4,
          "y": 8,
          "width": 60,
          "height": 18,
          "pixels": 180,
          "grade": 4,
          "component": "Button",
          "file": "src/ui/Button.tsx",
          "fingerprint": "v1:9f2c41ab8d0e5573",
          "cause": true
        }
      ]
    }
  ],
  "notObserved": [
    { "subject": "route:/settings", "kind": "failed", "because": "navigation timed out" }
  ]
}
```

`identity` is the machine and renderer the pixels came from — what a baseline is
only comparable within. Each observation's `verdict` is the run's answer for that
one subject: `unchanged`, `changed`, `new` or `ignored`. Its
`regions` are the rectangles of the diff, each naming the component and pixel
count that explain it.

An observation's `origin` is where its subject comes from: the story's `title`,
`name` and `file`, or the route's `address` without its credentials and query. It is
absent when the run knew of none.

`notObserved` lists subjects the run planned and has no answer for, each
`excluded`, `failed` or `unreached`. **Absent is not empty**: a report written
by something other than `variance run` may have no record of what it skipped,
and that is a different fact from "it skipped nothing". Read it before you print
"nothing to review" — a run that planned 300 subjects, failed on 50 and found
250 unchanged has an all-clean observation list.

Three further fields are present only when the run had something to put in them:

- `narrowing` — the ref the run was configured to observe from (`--since`), and
  where the recorded execution index stands: the commit it was written at, and
  how many files the working tree differs from it by. A run that observed
  everything includes the second half alone, which is what makes the option
  visible to a reader who never passed one. Absent `index` means there is
  nothing to diff from; it never means the index is current, which is `changed:
  0`.
- `drift` — design tokens whose value changed in this run, each with what it
  changed from, what it changed to, and how many approved steps it took to get
  there. This is what a single comparison structurally cannot show: eleven
  correct 2px approvals sum to a 22px move nobody reviewed.
- `journeys` — for a build instrumented with `testSelectionProbes()` from
  `@variance-authority/sense`, the modules where the run's subjects covered
  different regions of the source, plus the pool of subjects that answer is drawn
  from. Absent means no execution journal was written — most builds have no
  probes — and never that every subject took the same path through the source.
  The terms are in [journeys](https://variance-authority.dev/docs/journeys).

### Signals beside the verdict

An `ObservationRecord` can come with `signals`: independently measured
boundaries — `document`, `pixels`, `accessibility` and `presentation`. A missing
member means that boundary was never measured, not that it was clean.

`signals.presentation` retains what changed in the rendered relationships between
elements, beside the document, pixel and accessibility boundaries. It does not
change the verdict. A comparable presentation signal has the two digests,
information counts, and `introduced`, `resolved` or `persisted` effects; an
empty `effects` list means both sides were measured and no relationship changed.
A side with no reading, or no layout findings, makes the signal `changed` with
a `because` that names that side and no effects.

The CLI passes the signal through both the pixel-compared path and the path
where a subject's document digest matched the baseline's, so it was declared
unchanged without being repainted at all. The JSON file, HTML report, text
report, MCP description and Tribunal record all read that stored value rather
than re-running the analysis. The producing API is in
`@variance-authority/presentation`.

## Entrypoints

| entrypoint | requires | exports |
|---|---|---|
| `.` | nothing | `RunReport`, `ObservationRecord`, `PresentationSignalRecord`, `RegionRecord`, `NotObserved`, `clusterChanges`, `adjudicateRun`, `changelogOf` |
| `./file` | a filesystem | `readRunReport`, `writeRunReport`, `readSuiteIndex`, `writeSuiteIndex` |
| `./map` | a browser to draw in; nothing to encode or decode | `mapPane`, `drawAddress`, `PANE_STYLE`, `MAP_STYLE`, `encodeMap`, `decodeMap`, `MAP_ENTRY` |
| `./suite-index` | nothing | `suiteIndexOf`, `encodeSuiteIndex`, `decodeSuiteIndex`, `SuiteIndex`, `SubjectCoverage`, `SuiteProvenance` |

Import `./file` only when this process should read or write a local path. An
object store, a pull request comment or a socket carries the same `RunReport`
value without it.

`./map` draws a project's code map: `variance view` and a Tribunal deployment both
draw with it. `mapPane` says what each address shows, `drawAddress` draws one into an
element, and every name goes in as text. `encodeMap` and `decodeMap` carry
the map between machines as data, and `decodeMap` refuses anything else.

`./suite-index` is the part of a report that is not about the run: what the suite
is made of — its subjects, its components, every name each one goes by. That is a
fact about the commit, it changes only when the suite does, and it is read
far more often than a run happens. `suiteIndexOf` takes it out of a report as
bytes, addressed by that commit, small enough for a cache to keep and stable
enough that two machines composing the same suite write the same file.
`decodeSuiteIndex` refuses anything else.

The index carries the lexicon whole, landmarks and `declaredIn` included, and
keeps a field nobody read apart from one read and found empty. An index that
`variance collect merge` wrote adds `coverage`, what became of every planned
subject, and `provenance`, the plan, config and build it was composed from; one
`suiteIndexOf` takes out of a run report leaves both out, because the report
already holds them. A version 1 index still decodes, with none of them filled
in.

## Check a run against what you said you were doing

`adjudicateRun` reads the run's changes back against your declared claims. Each
claim names a root — `component:Button`, `shape:<fingerprint>`, or a bare name
read as a component — matched exactly, with an optional cap on how many subjects
it may reach:

```ts
// adjudicate.ts — node --experimental-strip-types adjudicate.ts
import { adjudicateRun, describeAdjudication } from '@variance-authority/report';
import { readRunReport } from '@variance-authority/report/file';

const report = await readRunReport('.variance/report.json');
const answer = adjudicateRun(
  report,
  [{ root: 'component:Button', reason: 'new brand accent', maxSubjects: 3 }],
  // Claim fields this resolution does not read, named so the answer can say so.
  { unchecked: ['viewport'] },
);

console.log(describeAdjudication(answer));
```

### What you get

On the same run:

```
Every declared edit landed; something you did not declare also moved.
1 claim(s): 1 delivered, 0 undelivered, 0 overreached, 0 unobservable. 1 unclaimed change(s).

  [delivered] component:Button
      declared (new brand accent) and delivered: component:Button changed in 3 subject(s): component:Button/primary, component:Button/disabled, route:/checkout. Not checked here: viewport.
      src/ui/Button.tsx

  [unclaimed] Card
      Card moved and no claim covers it — 1 subject(s), 240 pixel(s), nothing it can settle on its own
      src/ui/Card.tsx

  [not observed] 1 subject(s) were not looked at, so every line above is bounded by what this run saw: route:/settings
```

Lower `maxSubjects` to 2 and the same claim comes back `[overreached]` —
"the change is the intended one, its reach is not". A claim comes back
`delivered`, `overreached`, `undelivered` or `unobservable`.

`undelivered` is the one no diff produces on its own: a component that rendered
and held still, which means your edit did not take. Telling that apart from
*never rendered here, so nothing in this run is evidence either way* needs the
report's `composition.components` — which components the run's subjects rendered
at all. With it, the two cases separate into `undelivered` and `unobservable`;
without it, `adjudicateRun` cannot make the distinction, answers `unobservable`
and gives the missing census as its `because` rather than guessing.

`unchecked` is how a caller keeps a claim it could not verify. A boundary that
parses claims from an agent — the MCP tool, the CLI — passes through the field
names this resolution does not read, and the answer ends `Not checked here:
viewport` instead of reporting `delivered` about something nothing looked at.

## Record why a baseline is what it is

Use the report you reviewed and the result of the **completed** approval.
A shape identifies candidates for review. It cannot tell you which writes
succeeded. For the [CLI workflow](https://variance-authority.dev/docs/changelog#in-a-repository-the-commit-message),
`accept --message-file` writes the message for you.

For a programmatic integration, pass the `AcceptResult` returned by
`await accept(options)` from `@variance-authority/cli`, the same report,
the actual selection mode and the time of acceptance. Only `accepted`
contains the ids for the changelog. The result lists refusals separately
and counts unchanged subjects whose metadata was refreshed.

```ts
import type { AcceptResult } from '@variance-authority/cli';
import {
  changelogOf,
  isRecorded,
  renderCommitMessage,
  type ChangelogSelection,
  type RunReport,
} from '@variance-authority/report';

export function messageFor(
  report: RunReport,
  result: AcceptResult,
  selection: ChangelogSelection,
  at: string,
  by: string,
) {
  const record = changelogOf({
    report,
    accepted: result.accepted.map(({ subject }) => subject),
    selection,
    at,
    by,
  });
  if (!isRecorded(record)) throw new Error(record.because);
  return renderCommitMessage({
    message: 'chore(variance): regenerate baselines',
    record,
  });
}
```

If `result.accepted` is empty, this helper throws with the following
reason. Do not use an earlier message in its place.

```text
nothing was accepted, so there is no baseline update to explain. A record written here would say a change landed that did not
```

### What you get
For a shape approval by `marina` that promoted two of three subjects, the
message includes the following trailers.

```
chore(variance): regenerate baselines

v1:9f2c41ab8d0e5573 Button src/ui/Button.tsx 2/3

run ci-4821 @ a1b2c3d --shape marina

Variance-Run: v1 eyJjaGFuZ2Vsb2dWZXJzaW9uIjoxLCJydW4iOiJjaS00ODIxIiwiY29tbWl0Ijoi…
Variance-Change: v1 eyJmaW5nZXJwcmludCI6InYxOjlmMmM0MWFiOGQwZTU1NzMiLCJjb21wb25l…
```

The two trailers are one base64 line each, truncated above. `2/3` in the prose
is the count that makes the record honest: two subjects promoted, out of the
three this shape reached. The `Card` shape settles nothing on its own, so it
contributes no entry. `parseCommitMessage` gives back the full record —
`fingerprint`, `component`, `file`, `subjects`, `reached`, `cause` — and scans
the whole message for trailers rather than only the last paragraph, since a
squash merge moves them out of it.

`renderCommitMessage` takes exactly two things: `message`, the subject line in
your words, and `record`, what `changelogOf` returned. It writes no subject line
of its own, so a commit says what you meant it to say and the trailers list what
was promoted.

`changelogOf` takes:

| option | what it decides |
|---|---|
| `report` | the run the reviewer read. Nothing is re-derived from bytes; the entry is evidence about a decision, not a second opinion about an image |
| `accepted` | the subjects actually promoted. Entries are the intersection with each cluster, never the cluster's own list — `accept --shape` refuses by name any subject where the shape is not known to be the whole change, and an entry copying the cluster would claim those too |
| `selection` | `named`, `shape` or `all`. Recorded rather than inferred: a regeneration under `--all` and a reviewed subject are different amounts of review |
| `at` | ISO 8601, injected. Nothing written into a record comes from a hidden clock |
| `project` | optional; the name the run is scoped by |
| `by` | optional; who accepted |
| `entries` | optional; entries you already formed, appended after the clustered ones. A change to an interface is the same kind of fact and has no rectangle. An entry with no fingerprint, no subjects, or fewer reached than promoted is refused rather than written |

It returns an `Unrecordable` with a `because` — never an empty record, which
would read as "nothing changed" — when nothing was accepted, or when the report
names no run id to attribute the baseline to. `isRecorded` narrows between the
two.

The record omits a changed-pixel count (the regions already show where the
change was), rendered prose, and any derived total. `changelogVersion` changes
only when an existing field's meaning changes; a reader keeps keys it does not
recognise, so a new field does not need one.

Reading it back where baselines are commits is `@variance-authority/store`'s
`readChangelog`; where they are rows it is `@variance-authority/tribunal`'s.

## What the reader refuses

`readRunReport` validates rather than casts. It throws on:

- an unknown `runVersion`, including one from a future writer
- a malformed `notObserved` entry
- a presentation transition missing the before/after evidence it requires

You get a fully-typed `RunReport` back, or an error — never a partially-parsed
value with fields silently absent. An absent `notObserved` stays absent rather
than becoming an empty list.

---

**[@variance-authority/report](https://variance-authority.dev/reference/packages/report)** is part of [Variance Authority](https://variance-authority.dev) — [documentation](https://variance-authority.dev/docs) · [GitHub](https://github.com/Variance-Authority/variance-authority/tree/main/packages/report) · MIT
