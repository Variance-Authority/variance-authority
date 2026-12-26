# Reach

## Responsibility

Decides which **subjects** a change could have moved, on the shape of source at
rest and on what an execution was witnessed to enter; and names the other
unmerged changes that touch the same files and lines.

## Logical role

It is why a run observes the **subjects** a change could have moved rather than
all of them, and why it observes all of them when it cannot tell. It holds two
grounds that answer the same question from opposite directions — one over the
shape of source at rest, one over what an execution was witnessed to enter — and
the rules that decide when neither may narrow.

## Boundary

It observes nothing, paints nothing, compares nothing, issues no **verdict** and
computes no build graph: a **job** is one unit with the files it touched, and
another tool's affected-project answer arrives as a **seed** rather than as a
selection. It does not gate — a **subject** it
excluded is stated by name for [report](../report/README.md) to carry.

Beside `job`'s recorded run, it starts `janus`'s, which rolls named files back to their base
text under a command on the head's code. It fails that run only when a served file went
unread: a proof the run saw the base, not a verdict on what the tests found.

It starts `proves`'s runs the same way. It serves supported regions that a
recorded test entered, with each broken whole or in part, under a command that
runs that test. What each run's own record says of how the test ended, and whether its run entered the
region, says whether the test needs the region to run, and under a break of one
part, whether it also checks it, which is reach
tested by a run. It is not a **verdict**: no subject
is judged, and a survivor is named with what it cannot tell apart. Each answer
is kept under the record's cache root by what its run's record says the test
read, and a later ask runs only the breaks whose reads changed.

It starts `culprit`'s runs on other trees: the files a red run failed, under the
caller's command, until one commit or none explains them. It reads which runs
were green from the code forge and writes nothing there. It is not a **verdict**
either: it says which tree a test fails on, and leaves the commit in place. The
[code forge](../../externals/code-forge.md)'s integration is what proposes the
revert.

## Technology

TypeScript on Node. `oxc-parser` and `oxc-resolver` for reading and resolving
source; interned typed-array structures in compressed-sparse-row form for the
graph and the execution record; Git plumbing for content digests and for the
diff, and for reading a lockfile at a revision; `AsyncLocalStorage` for scoping
an execution inside a service process.

## Implementation coordinates

- `packages/sense/src/` — the scan, the resolver, the published source index
- `packages/sense/src/lock/` — the lockfile readers and the install comparison
- `packages/sense/src/instrument/` — the source transform that marks regions
- `packages/sense/src/test-selection/` — the execution record and its queries
- `packages/core/src/relate/` — the graph, its traversals, and the closure fold
- `packages/cli/src/commands/` — `run-select.ts`, `affected.ts`, `reach.ts`,
  `journey.ts`, `story.ts`, `since.ts`, `changes.ts`,
  `installed.ts`, `index-command.ts`, `source-graph.ts`, `grow.ts`
- `packages/sense/src/story/` — the order one case visited, and the route read
  from it
- `packages/sense/src/janus/` and `packages/cli/src/commands/janus.ts` — a
  file served at another version, in place, under a command's processes
- `packages/sense/src/janus/extreme.ts` and `packages/cli/src/commands/proves.ts`
  — a recorded test's regions, each broken in the extreme and served under the
  command that runs it
- `packages/cli/src/commands/culprit.ts` and `packages/sense/src/recorded-failures.ts`
  — the files a red run failed, run again on other trees until one commit, or
  none, explains them; what the record reached orders the commits and removes none

## Communicates with

- → [`acquisition`](../acquisition/README.md) — the narrowed subject list
- → [`retention`](../retention/README.md) — a request for which components each
  baseline recorded, read from its sidecar without touching an image
- → [`report`](../report/README.md) — which subjects were not observed, and the sentence saying why
- ← [`normalization`](../normalization/README.md) — which component a source file declares
- ← the code forge — which runs of a branch were red and green, and the records they uploaded
- ← [`runtime`](../runtime/README.md) — witnessed crossings, and the journeys
  that connect an execution in one process to a subject in another

## Uses

### [acquisition](../acquisition/README.md)

#### Why

Narrowing is only worth anything if something acts on it, and the act is *not
reaching a state*. Handing over a list rather than a filter keeps the decision
here and the cost there: a **subject** excluded is a state nobody drives, which
is where the whole saving lives.

#### What I need from it

A plan naming every **subject** by id before anything is reached, so exclusion
is subtraction from a known set rather than a guess about what would have
existed; and the guarantee that what it is handed is what it observes, with no
second opinion applied downstream.

#### What would make me leave

If reaching a state became cheap enough that observing everything cost nothing,
this coupling would carry no value. It would also end if acquisition began
deciding for itself which of the handed **subjects** to skip, because two
selectors mean the sentence a run prints is not the reason it skipped.

### [retention](../retention/README.md)

#### Why

*What a subject is made of* can be predicted by a bundler graph or established
by the last run that painted it. The stored **baseline** already records the
**component hashes** the document it came from carried, so the second answer
needs no plugin, no stats file and no second build — and it is a fact rather
than a prediction.

#### What I need from it

The component names one **baseline** recorded, looked up per **subject** under
its identity, read from the sidecar beside the image and never by decoding the
image. A **subject** with no **baseline** and one whose **baseline** carries no
component list are both unknown and both observed
([absent is not empty](../DOMAIN.md#identity-and-retention)).

#### What would make me leave

If a **baseline** stopped carrying what its document said, the structural ground
would have nothing to match a reached component against and would narrow only on
declarations. If the store could not answer cheaply per **subject**, the lookup
would cost more than the collections it saves.

### [report](../report/README.md)

#### Why

A **subject** that was excluded and a **subject** that passed are the same
silence, and silence is the failure this system exists to refuse. The exclusion
is only defensible if it leaves a written trace, and the artifact that carries
traces is owned by neither its writer nor its readers.

#### What I need from it

A place for a **not observed** entry that names the **subject** and the reason;
a place for the reachability trail, so *`Button` is affected because
`src/tokens.css` → `src/button.css` → `src/Button.tsx`* survives into the
artifact; and a place for the changed files the walk could not place, counted
apart from what was found.

#### What would make me leave

If the artifact reduced a refusal to a count, or folded *we could not narrow*
into *nothing needed narrowing*, the trace would stop being evidence and this
block would have to print its own.

## Components

| Component | Responsibility |
|---|---|
| [source-scan](./source-scan/README.md) | Walking a checkout once and turning each file into its resolved outgoing edges, its content digest, and what it declares |
| [source-index](./source-index/README.md) | Holding the checkout's published file records, updated in layers by one step, so every reader reads them instead of scanning |
| [installed](./installed/README.md) | Reading the lockfile at two revisions and naming which packages the install moved, transitive bumps traced up to their parents |
| [relations](./relations/README.md) | The typed bidirectional graph of what depends on what, and the two traversals that walk it either way |
| [closure](./closure/README.md) | Hashing a node over everything it rests on, so sameness is proven without consulting a ref |
| [selection](./selection/README.md) | Deciding which subjects to observe from both grounds, each removing only what its own evidence proves |
| [instrument](./instrument/README.md) | Cutting source into arrival regions and splicing a presence probe in front of each one |
| [crossings](./crossings/README.md) | The record of which tests entered which region, and the answers taken from it |
| [journey](./journey/README.md) | Carrying a **journey** across process boundaries under one opaque identity, and joining what each participant reported into one path |
| [story](./story/README.md) | Taking the order one case visited, when asked, and reading it back as a route through declarations, a part at a time |
| `packages/sense/src/source-index-format.ts`, `packages/sense/src/source-index-file.ts`, `packages/sense/src/immutable-log.ts`, `packages/sense/src/ordered-map.ts` | L5 — the segmented binary codec and the ordered structures the source index is written through |
| `packages/sense/src/test-selection/format.ts`, `packages/sense/src/test-selection/format-validation.ts` | L5 — the versioned binary codec for the execution record |
| `packages/sense/src/test-selection/vitest.ts` | L5 — the runner configuration wrapper that installs the instrument and persists what it recorded |

## Diagram

```mermaid
flowchart TB
  NORM[normalization] -->|which component a file declares| SCAN

  subgraph reach
    SCAN[source-scan] --> INDEX[source-index]
    INDEX --> REL[relations]
    INS[installed] --> REL
    INS --> SEL
    REL --> CLO[closure]
    REL --> SEL[selection]
    CLO --> SEL
    INST[instrument] --> CROSS[crossings]
    INST --> JRN[journey]
    JRN --> CROSS
    INST --> STORY[story]
    CROSS --> STORY
    CROSS --> SEL
  end

  RUN[runtime] -->|crossings and journeys| JRN
  SEL -->|which components each baseline recorded| RET[retention]
  SEL -->|the narrowed subject list| ACQ[acquisition]
  SEL -->|what was not observed, and why| REP[report]
```
