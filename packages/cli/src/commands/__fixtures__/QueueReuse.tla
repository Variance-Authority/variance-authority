-------------------- MODULE QueueReuse --------------------
EXTENDS FiniteSets, Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

Files == {"other", "total"}
Scenarios == {"checked-tree", "disjoint", "historical-revert", "wrong-mainline",
              "superseded-head", "dirty-tree", "two-prs", "unrecorded-file"}

ExactlyOneCurrentPR(scenario) ==
  scenario \notin {"superseded-head", "dirty-tree", "two-prs"}

EqualTree(scenario) == scenario \in {"checked-tree", "wrong-mainline", "dirty-tree", "unrecorded-file"}
PassedBaseIncluded(scenario) == scenario \in {"checked-tree", "dirty-tree", "unrecorded-file"}
Clean(scenario) == scenario # "dirty-tree"

MainAtSomePoint(scenario) ==
  CASE scenario = "historical-revert" -> Files
    [] scenario = "wrong-mainline" -> {"other"}
    [] OTHER -> {"total"}

OnlyOneSide(main) ==
  {file \in Files : (file = "other" /\ file \notin main)
                   \/ (file # "other" /\ file \in main)}

WholeTreeProof(scenario) ==
  EqualTree(scenario) /\ PassedBaseIncluded(scenario) /\ Clean(scenario)

EligibleReuse(scenario) ==
  IF WholeTreeProof(scenario) THEN Files
  ELSE IF ExactlyOneCurrentPR(scenario) THEN OnlyOneSide(MainAtSomePoint(scenario))
  ELSE {}

Reuse(scenario) ==
  IF Policy = "trust-matching-tree" /\ EqualTree(scenario) THEN Files
  ELSE IF Policy = "endpoint-only" /\ scenario = "historical-revert" THEN OnlyOneSide({"total"})
  ELSE EligibleReuse(scenario)

Collected(scenario) ==
  IF scenario = "unrecorded-file" THEN Files \cup {"unrecorded"} ELSE Files

ShardFiles(scenario, skip) ==
  LET inventory == IF Policy = "trust-recorded-inventory" THEN Files ELSE Collected(scenario)
  IN Cardinality(inventory \ skip)

Init == state = [phase |-> "start"]

Plan ==
  /\ state.phase = "start"
  /\ \E scenario \in Scenarios, ordinary \in SUBSET Files:
       LET skip == ordinary \cup Reuse(scenario)
       IN state' = [phase |-> "planned", scenario |-> scenario, ordinary |-> ordinary,
                    skip |-> skip, shardFiles |-> ShardFiles(scenario, skip),
                    wholeTreeProof |-> WholeTreeProof(scenario)]

NoUnearnedReuse ==
  state.phase = "planned" => (state.skip \ state.ordinary) \subseteq EligibleReuse(state.scenario)

NoLostOrdinarySkips ==
  state.phase = "planned" => state.ordinary \subseteq state.skip

NoLostCollectedFile ==
  state.phase = "planned" => state.shardFiles = Cardinality(Collected(state.scenario) \ state.skip)

Export ==
  IF state.phase = "start" THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    scenario |-> state.scenario,
    ordinary |-> state.ordinary,
    skip |-> state.skip,
    wholeTreeProof |-> state.wholeTreeProof,
    shardFiles |-> state.shardFiles
  ]))
============================================================
