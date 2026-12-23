# Story

«service»

## Responsibility

Takes the order one test case visited instrumented source, when a run asks for
it, and reads it back as a **story**: a numbered route through declarations,
drawn at the finest level that fits a page and read a part at a time.

## Bounded context

[Reach](../../DOMAIN.md#reach)

## Inputs and outputs

In: every probe hit in one realm, in the order it happened, while a run asks for
stories, with the time of each on a live head's clock; which case was open at each hit, and which test line, a hook's marked;
what each test line changed on the realm's document;
under Playwright, the requests each test line sent and what came back on it;
what a package's setup
file tells the realm's note channel as it happens, without importing sense;
from a page `@variance-authority/playwright`'s harness opened in Node, what it
printed, threw and loaded, told to the same note channel;
from a page, each drain's tape, which the runner names with the case and the
line it was drained under, or, from a page under Vantage, each execution's
part as `reportPage` names it; from a Rust test's process, every basic block it
ran as SanitizerCoverage numbers them, and the table that places each guard;
and, to name what was visited, the region inventory
the record beside it holds. Out: one **story** per case,
written beside the record the run writes; read back, a route of numbered steps —
declarations with, when steps are drawn, the branches and loops each went
through drawn as the code nests them, every arm counted and an arm the case took
nowhere marked beside the ones it took, modules loaded along the way as one
step, a loop drawn once with how many times it went round — drawn by packages,
files, declarations, steps or every step, whichever is the finest that fits;
or, asked for, the loops and callbacks whose every round made some of the same
visits, ranked by the visits made again and never judged; or, across every case
the flags name, the functions whose visits outgrew the list they were handed,
ranked by the visits beyond it and never judged; or, across the same cases,
the callers that called one function more than once each time they ran, ranked
by the visits beyond one call, the ones whose work grows across stories or
within one marked first, and never judged.

## Depends on

- [`instrument`](../instrument/README.md) — the probes, which report every hit
  to whatever stands behind their global, so order is taken without changing
  what the transform emits
- [`crossings`](../crossings/README.md) — the region inventory that turns a
  visited ordinal into a declaration with a name and a span

## Used by

Nothing in this block. A **story** is read by a person or an agent about to
change code a case goes through, and by `variance grow --function`, which reads
the `handed` notes at a function's stops, and the `returned` notes of each value a guard reads
that no parameter holds, noted at the guard, across the cases that ran it. Nothing
that selects tests reads one.

## Boundary

A **story** rides a **journey** and never alters it: the presence the run
records while a story is taken is byte for byte the presence it records
without one. It is written beside the record, never into it, and nothing that
selects or compares reads it. Which cases a story is taken for is the runner's
business; asking for stories takes one for every case the run runs.

It is a map, not a trace. The stamps of a live head's visits are distances
between recorded steps, and nothing a comparison reads. The route is drawn at the grain of a declaration,
because the question is which parts of the system a case goes through and in
what order; the arms taken inside a declaration and how many times are carried
on its step, the arms it never went into are carried once for the route, and
the order of every visit inside it stays on the tape. A package
is the one its manifest says, never one computed from how the code is called. Steps are numbered and the number is the only join between
parts of a route. A visit stays on the tape and a recorded return sits beside
it. The route draws no step as another's parent. `--amplifiers` reads calls
from function entries and uses the matching returns to keep their callers on
the stack. Where a return cannot be matched, later body visits help place the
end of the call. A function nothing instrumented called belongs to the runner.

What a **story** could not keep is said, not dropped: visits past its limit,
another case's work that ran inside this one, a case that threw. A module whose
regions the record does not hold at the text the story visited stays on the
route as its file and is named as unresolved; it is never matched to a region
by guess.

The Node tap also counts regions and completed synchronous calls while it
records a case. Those counts carry the same module ids and region ordinals
as the route. The detectors can use them beyond a full tape. A suspension or
an ambiguous recursive unwind leaves the call evidence unavailable from the
tap. The route and its clock still have their own limit.

## Implementation coordinates

- `packages/sense/src/instrument/story-tap.cts` — the root that stands in front
  of the engine, tapes every hit and forwards it
- `packages/sense/src/instrument/story-evidence.cts` — the counts of regions and
  completed calls the Node tap took while it recorded the route
- `packages/sense/src/instrument/story-listen.cts` — what a realm announces and
  prints, put on its tap as notes
- `packages/react/src/story-suspense.ts` — the watch that tells the story each
  Suspense boundary that shows its fallback or unlocks, as it does, started on
  the realm's page by `@variance-authority/react/story`
- `packages/react/src/identity.ts` — which component instance is rendering, as
  the tap asks it through the same entry
- `packages/sense/src/instrument/story-frames.cts` — what a browser reports of
  its frames, placed on the tap by the time it gives
- `packages/sense/src/test-selection/journey-story.ts` — a live head's tap,
  which tells each journey's story once and lets it go
- `packages/sense/src/test-selection/collectors.cts` — where a realm installs
  the tap instead of the engine, and writes each case's story as it settles
- `packages/sense/src/story/page.ts` — the script that makes a page tape, and
  the assembler that lays one case's page drains end to end as one story
- `packages/sense/src/story/page-story.ts` — one page drain's tape, as the page
  hands it over
- `packages/playwright/src/page-story.ts` — tells the note channel what a page
  the Node harness opened printed, threw and loaded
- `packages/sense/src/story/page-told.ts` — a page under Vantage, built with
  the story switch, taping as a live head does and telling each execution's
  story to `reportPage`
- `packages/sense/src/test-selection/carried-stories.ts` — the hooks that leave
  a page case's tape on its result's `meta`, and the writer both page runners
  call with the names the result gives the case
- `packages/playwright-test/src/documents.ts` — the recorder's document drain
  a Playwright case's story rides: every context it opens taped, and drained
  under the spec line each statement is on
- `packages/playwright-test/src/requests.ts` — what a Playwright case's
  contexts sent and got back, told at the end of each spec line
- `packages/sense/rust/variance_tape.rs` — the runtime linked into a Rust test
  executable that writes each guard hit to its process's tape
- `packages/sense/native/src/rust_story.rs` — places each guard on a region of
  the Rust cut by the executable's line tables, and writes each test's story
- `packages/sense/src/test-selection/cargo-stories.ts` — the taped build's flags
  and environment, and the writer `variance cargo` calls with each test's tape
- `packages/sense/src/story/story-regions.ts` — the regions a story's rows stand
  for, from the record beside it
- `packages/sense/native/src/story_repeats_text.rs` — compares the rounds of one
  loop, read from the tape, since the route keeps only their count
- `packages/sense/src/story/growth.ts` — joins the length of the list a call was
  handed to the visits it made, across stories
- `packages/sense/native/src/story_amplifiers.rs` — walks a story as calls on
  an inferred stack, the walk `--growth` charges its calls from too
- `packages/sense/native/src/story_amplifier_rows.rs` — ranks and marks the
  callers that multiply work, read across stories
- `packages/sense/native/src/story_amplifiers_napi.rs` — reads the stories
  asked about in parallel, names their rows through the record beside each,
  and hands back only the top rows
- `packages/sense/native/src/story_file.rs` — a story file's bytes read back in
  the addon, as `format.cts` writes them
- `packages/sense/src/story/amplifiers.ts` — the addon's rows, named by the
  cases and the checkout
- `packages/cli/src/commands/story-amplifiers.ts` — `variance story
  --amplifiers` as text or JSON
- `packages/sense/src/story/format.cts` — one case's story on disk
- `packages/sense/src/story/story-bytes.cts` — a story's bytes, written with
  nothing but the language, so a page writes them as Node does
- `packages/sense/src/story/directory.ts` — the variable that asks for stories,
  and where they sit beside each record
- `packages/sense/native/src/story_route.rs` — a story named through the record
  beside it, read as a route, with when each step of a live head's ran
- `packages/sense/native/src/story_fold.rs` — tandem repeats folded, so a loop is
  drawn once
- `packages/sense/native/src/story_view.rs` — the numbered route, the overview,
  and the windows through one file or package or around one step
- `packages/sense/native/src/story_tree.rs` — a step's arms drawn as the code
  nests them, from the region paths
- `packages/sense/native/src/story_levels.rs` — the levels a part is drawn at,
  the one picked, and the packages passed through
- `packages/sense/native/src/story_text.rs` — a route as text, a step a line
  with its arms and what was handed there
- `packages/sense/native/src/story_answer.rs` — one case's answer, text or
  JSON, drawn in the addon so only the answer crosses; `variance story` asks it
  through `story/answer.ts`
- `packages/sense/native/src/story_told.rs` — what `ask ran` prints for a told
  execution, from the heads' stories
- `packages/sense/native/src/story_handed.rs` — the values handed at each place,
  read off the route for `variance grow --values`
- `packages/cli/src/commands/story.ts` — `variance story`, the route as text or
  JSON
- `packages/sense/native/src/package_owners.rs` — the package a file is in,
  from the nearest manifest; the addon's story answer asks it

## Diagram

```mermaid
flowchart LR
  INST[instrument] -->|every hit, in order| STORY[story]
  REALM[[the realm that executes]] -->|which case is open| STORY
  CROSS[crossings] -->|the regions a visit names| STORY
  STORY -->|the route, a part at a time| READER[[a person or an agent]]
```
