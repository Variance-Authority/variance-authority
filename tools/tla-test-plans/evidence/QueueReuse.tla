-------------------- MODULE QueueReuse --------------------
\* Promises: ../split-runs.md
\* Part: the merge queue, before anything runs. The pull request was tested already;
\*   `variance select --ran-at` asks which of its results still hold for the commit the queue
\*   is about to land. QueueHandoff then gives the other files to shards.
\* Question: which test files need no second run on the merged commit?
\* If wrong: a file is skipped on the strength of a run that saw other code, and a failure
\*   lands on `main`; or the queue runs everything again and merges are slow.
\* Leaves out: how the files left are split and run (QueueHandoff, QueueCarry), and how the
\*   ordinary selection skips a file, which is an input here (SelectionHandover).
\* Held by: `selectSuite` in `packages/cli/src/commands/select-command.ts` and `shardsOutput`
\*   in `shards-command.ts`, through `select-tested-contract.tla.test.ts` beside them. Each
\*   scenario is replayed with one ordinary selection; the others are checked here only.
EXTENDS FiniteSets, Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `trust-matching-tree`: the same files on disk mean the same result, though the run may
\*     have been judged against another mainline, or this checkout may hold uncommitted edits.
\*   `endpoint-only`: compares mainline then with mainline now, and misses what came and went.
\*   `trust-recorded-inventory`: a test file the record has never seen is left out unnamed.
CONSTANT Policy
VARIABLE state

Files == {"other", "total"}
\* What happened between the tested run and the queue. "disjoint" is a mainline that moved
\* on in other code than the pull request's.
Scenarios == {"checked-tree", "disjoint", "historical-revert", "wrong-mainline",
              "superseded-head", "dirty-tree", "two-prs", "unrecorded-file"}

\* The merged commit has the same files as the one that was tested.
EqualTree(scenario) ==
  scenario \in {"checked-tree", "wrong-mainline", "dirty-tree", "unrecorded-file"}
\* The tested commit already contained the mainline that it lands on.
PassedBaseIncluded(scenario) == scenario \in {"checked-tree", "dirty-tree", "unrecorded-file"}
WholeTreeProof(scenario) ==
  EqualTree(scenario) /\ PassedBaseIncluded(scenario) /\ scenario # "dirty-tree"

ExactlyOneCurrentPR(scenario) ==
  scenario \notin {"superseded-head", "dirty-tree", "two-prs"}

\* What the policy sees mainline reach. "endpoint-only" compares the two tips, so it misses a
\* change that was reverted in between.
MainAtSomePoint(scenario) ==
  CASE scenario = "historical-revert" -> IF Policy = "endpoint-only" THEN {"total"} ELSE Files
    [] scenario = "wrong-mainline" -> {"other"}
    [] OTHER -> {"total"}

\* The pull request reaches "other" alone.
\* A file reached by the pull request or by mainline alone behaves as it did when last run. One
\* reached by both has never run on the two together.
OnlyOneSide(main) == {file \in Files : (file = "other") # (file \in main)}

Reuse(scenario) ==
  IF WholeTreeProof(scenario) \/ (Policy = "trust-matching-tree" /\ EqualTree(scenario)) THEN Files
  ELSE IF ExactlyOneCurrentPR(scenario) THEN OnlyOneSide(MainAtSomePoint(scenario))
  ELSE {}

\* "extra" is on the merged tree and has no row in the recording.
Collected(scenario) ==
  IF scenario \in {"unrecorded-file", "historical-revert"} THEN Files \cup {"extra"} ELSE Files

Init == state = [phase |-> "new"]

\* The queue is asked about a suite some of which the ordinary selection already skips.
Ask ==
  /\ state.phase = "new"
  /\ \E scenario \in Scenarios, ordinary \in SUBSET Files:
       state' = [phase |-> "asked", scenario |-> scenario, ordinary |-> ordinary]

\* The files it does not skip are counted into the shards.
Plan ==
  /\ state.phase = "asked"
  /\ LET inventory == IF Policy = "trust-recorded-inventory" THEN Files
                      ELSE Collected(state.scenario)
         skip == state.ordinary \cup Reuse(state.scenario)
     IN state' = [phase |-> "planned", scenario |-> state.scenario, ordinary |-> state.ordinary,
                  skip |-> skip, run |-> inventory \ skip]

Next == Ask \/ Plan

\* The files whose earlier pass still answers for the merged tree, world by world. In
\* "historical-revert" both sides reached "other", though the two tips do not show it. In
\* "wrong-mainline" the equal tree was tested on another base, both sides reached "other", and
\* neither reached "total", so only the ordinary selection may skip it. In the remaining worlds
\* the tested commit is not what merged: a newer head, a second pull request, uncommitted edits.
StillPasses(scenario) ==
  CASE scenario \in {"checked-tree", "disjoint", "unrecorded-file"} -> Files
    [] scenario = "historical-revert" -> {"total"}
    [] OTHER -> {}

\* A skipped file claims that it passes on the merged tree. A file left to a shard is a gap.
Question(file) == <<file, "merged tree", "passes">>
Pass(file) == [subject |-> file, scope |-> "merged tree", question |-> "passes", outcome |-> "yes"]
pending == state.phase = "asked"
published == state.phase = "planned"
\* The test files the merged tree holds, stated apart from what the plan collects.
OnDisk == CASE state.scenario = "unrecorded-file" -> {"other", "total", "extra"}
            [] state.scenario = "historical-revert" -> {"other", "total", "extra"}
            [] OTHER -> {"other", "total"}
requested == IF state.phase = "new" THEN {}
             ELSE {Question(file) : file \in OnDisk}
readings == IF state.phase = "new" THEN {}
            ELSE {Pass(file) : file \in state.ordinary \cup StillPasses(state.scenario)}
\* Keeps: ../promises/evidence-belongs-to-its-text.md
claims == IF published THEN {Pass(file) : file \in state.skip} ELSE {}
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == IF published THEN {Question(file) : file \in state.run} ELSE {}

\* What the ordinary selection skips in a checkout of this scenario: "total", which the pull
\* request reaches in none of them. Where mainline reaches it, it is left to mainline's own
\* run. The laws hold from every starting selection; the exported cases are the ones a replay
\* can build.
CheckedOut(scenario) == {"total"}

Export ==
  IF ~published \/ state.ordinary # CheckedOut(state.scenario) THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> [scenario |-> state.scenario],
    answers |-> [
      ordinary |-> state.ordinary,
      skip |-> state.skip,
      wholeTreeProof |-> WholeTreeProof(state.scenario),
      shardFiles |-> Cardinality(state.run)]
  ]))
============================================================
