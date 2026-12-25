------------------------ MODULE SweepHistoryRead ------------------------
\* Promises: ../visual-review.md
\* Part: the history page of Tribunal, `GET /v1/flakiness`, while a CI job writes a new run to
\*   it. What the figures count is SweepHistory's.
\* Question: do the three figures on the page, runs, disagreements and sweeps, all come from one
\*   moment of the record?
\* If wrong: a page shows a disagreement in a run it does not count, and the rate of flakiness
\*   a developer reads never was true.
\* Leaves out: which entries count (SweepHistory), and several writers at once.
\* Held by: `createTribunal` in `packages/tribunal/src/worker.ts`, through
\*   `sweep-history-read.tla.test.ts` beside it, with SQLite in place of Cloudflare's D1. The
\*   history server in `packages/server` is not held to it.
EXTENDS Naturals, Sequences, TLC, Json

\* `snapshot` is the right one: one read takes all three figures. The wrong ones:
\*   `split`: each figure is read by itself, and a run may be written in between.
\*   `stale`: an old copy answers, though the run was written before the page was asked for.
CONSTANT Policy
VARIABLES committed, asked, read, published

\* A commit makes a run, its occurrence and its examination visible together. The question
\* arrives with the first read, and `asked` is the version the record is at when it does.
Init == /\ committed = FALSE
        /\ asked = FALSE
        /\ read = <<>>
        /\ published = FALSE

Commit == /\ ~committed
          /\ committed' = TRUE
          /\ UNCHANGED <<asked, read, published>>

Read == /\ UNCHANGED <<committed, published>>
        /\ asked' = IF read = <<>> THEN committed ELSE asked
        /\ CASE Policy = "split" ->
                  /\ Len(read) < 3
                  /\ read' = Append(read, committed)
             \* A copy the commit has not reached answers for the record.
             [] Policy = "stale" ->
                  /\ read = <<>>
                  /\ read' = <<FALSE, FALSE, FALSE>>
             [] OTHER ->
                  /\ read = <<>>
                  /\ read' = <<committed, committed, committed>>

Answer == /\ Len(read) = 3 /\ ~published
          /\ published' = TRUE
          /\ UNCHANGED <<committed, asked, read>>

Next == Commit \/ Read \/ Answer

\* The page puts three counts side by side, so each is a finding about one version of the record.
Counts == <<"runs", "occurrences", "sweeps">>
Finding(i, version, seen) ==
  [subject |-> Counts[i], scope |-> version, question |-> "how many",
   outcome |-> IF seen THEN 1 ELSE 0]
\* The page is about the version it was asked at. No version is unreadable, so no gaps.
pending == read # <<>> /\ ~published
requested == IF read = <<>> THEN {} ELSE {<<Counts[i], asked, "how many">> : i \in 1..3}
\* A version holds all of the commit or none of it, and a later one leaves the earlier as it was.
readings == IF read = <<>> THEN {}
            ELSE {Finding(i, version, version) : i \in 1..3, version \in {FALSE, committed}}
\* Keeps: ../promises/an-answer-is-read-from-one-version.md
claims == IF published THEN {Finding(i, asked, read[i]) : i \in DOMAIN read} ELSE {}
\* Keeps: ../promises/answer-what-can-be-answered.md
gaps == {}

Export == IF committed /\ published THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [ question |-> [appendBeforeRead |-> asked],
    answers |-> [runs |-> IF read[1] THEN 1 ELSE 0,
                 occurrences |-> IF read[2] THEN 1 ELSE 0,
                 sweeps |-> IF read[3] THEN 1 ELSE 0] ])) ELSE TRUE
=========================================================================
