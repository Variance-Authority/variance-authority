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
\*   `trust-left-to-main`: a file that the ordinary selection left to `main` is taken for one
\*     that passed, though nothing has run it on this code.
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

\* The queue is asked about a suite some of which the ordinary selection already skips. It skips
\* a file for one of two reasons: the record answers for it, or only the mainline's commits
\* concern it, and then it is "left" to `main` with no answer (OwnChange).
Ask ==
  /\ state.phase = "new"
  /\ \E scenario \in Scenarios, ordinary \in SUBSET Files:
       \E left \in SUBSET ordinary:
         state' = [phase |-> "asked", scenario |-> scenario, ordinary |-> ordinary, left |-> left]

\* The files it does not skip are counted into the shards.
Plan ==
  /\ state.phase = "asked"
  /\ LET inventory == IF Policy = "trust-recorded-inventory" THEN Files
                      ELSE Collected(state.scenario)
         skip == state.ordinary \cup Reuse(state.scenario)
     IN state' = [phase |-> "planned", scenario |-> state.scenario, ordinary |-> state.ordinary,
                  left |-> state.left, skip |-> skip, run |-> inventory \ skip]

Next == Ask \/ Plan

\* The files left to `main` that the tested run does not answer for either. No shard runs them.
LeftOpen == IF Policy = "trust-left-to-main" THEN {} ELSE state.left \ Reuse(state.scenario)

\* The files whose earlier pass still answers for the merged tree, world by world. In
\* "historical-revert" both sides reached "other", though the two tips do not show it. In
\* "wrong-mainline" the equal tree was tested on another base, both sides reached "other", and
\* neither reached "total", so only the ordinary selection may skip it. In the remaining worlds
\* the tested commit is not what merged: a newer head, a second pull request, uncommitted edits.
StillPasses(scenario) ==
  CASE scenario \in {"checked-tree", "disjoint", "unrecorded-file"} -> Files
    [] scenario = "historical-revert" -> {"total"}
    [] OTHER -> {}

\* A file skipped on an answer claims that it passes on the merged tree. A file given to a shard
\* is a gap, and so is one left to `main`.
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
            ELSE {Pass(file) : file \in (state.ordinary \ state.left) \cup StillPasses(state.scenario)}
\* Keeps: ../promises/evidence-belongs-to-its-text.md
claims == IF published THEN {Pass(file) : file \in state.skip \ LeftOpen} ELSE {}
\* Keeps: ../promises/nobody-looked-is-said.md
\* Keeps: ../promises/the-merge-queue-is-fast.md
gaps == IF published THEN {Question(file) : file \in state.run \cup LeftOpen} ELSE {}

\* What the ordinary selection skips in every checkout a replay builds: the pull request reaches
\* "other" alone. In "wrong-mainline" the mainline did not reach "total", so the record answers for
\* it. In every other world the mainline alone did, so it is left to `main`. The laws hold from
\* every starting selection.
CheckedOut == {"total"}
LeftOnCheckout(scenario) == IF scenario = "wrong-mainline" THEN {} ELSE CheckedOut

Export ==
  IF \/ ~published
     \/ state.ordinary # CheckedOut
     \/ state.left # LeftOnCheckout(state.scenario)
  THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> [scenario |-> state.scenario],
    answers |-> [
      ordinary |-> state.ordinary,
      left |-> state.left,
      skip |-> state.skip,
      wholeTreeProof |-> WholeTreeProof(state.scenario),
      shardFiles |-> Cardinality(state.run)]
  ]))
============================================================
