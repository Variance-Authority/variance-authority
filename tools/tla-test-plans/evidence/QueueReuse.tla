-------------------- MODULE QueueReuse --------------------
EXTENDS FiniteSets, Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

Files == {"other", "total"}
Scenarios == {"checked-tree", "disjoint", "historical-revert", "wrong-mainline",
              "superseded-head", "dirty-tree", "two-prs", "unrecorded-file"}

EqualTree(scenario) ==
  scenario \in {"checked-tree", "wrong-mainline", "dirty-tree", "unrecorded-file"}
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
claims == IF published THEN {Pass(file) : file \in state.skip} ELSE {}
gaps == IF published THEN {Question(file) : file \in state.run} ELSE {}

\* What the ordinary selection skips in a checkout of this scenario. The laws hold from every
\* starting selection; the exported cases are the ones a replay can build.
CheckedOut(scenario) == IF scenario = "wrong-mainline" THEN {"total"} ELSE {}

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
