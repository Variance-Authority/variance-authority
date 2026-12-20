------------------- MODULE QueueHandoff -------------------
EXTENDS Naturals, FiniteSets, Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

\* Two shards, one fixed runner inventory, one leg, equal estimated times.
\* "extra" is collected but absent from the record. Only "total" can be reused.
\* This plan starts at admission. QueueReuse checks how Git evidence earns reuse.
Files == <<"other", "total", "extra">>
Inventory == {Files[i] : i \in DOMAIN Files}
Coordinates == {"head", "suite", "base", "tested"}
Identity == [key \in Coordinates |-> "same"]
Scenarios == {"healthy", "consumer-misses-ref", "planner-misses-ref", "consumer-misses-reading"} \cup Coordinates
First == 1
Second == 2

Init == state = [phase |-> "new"]

Plan ==
  /\ state.phase = "new"
  /\ \E scenario \in Scenarios:
       LET skip == IF scenario = "planner-misses-ref" THEN {} ELSE {"total"}
       IN state' = [phase |-> "planned", scenario |-> scenario,
                    admitted |-> Inventory \ skip, identity |-> Identity,
                    shards |-> [i \in {First, Second} |-> [result |-> "pending", files |-> {}]]]

HasReading(scenario, shard) ==
  scenario # "consumer-misses-reading" \/ shard = First

LocalGitReads(scenario, shard) ==
  scenario # "consumer-misses-ref" \/ shard = First

LocalIdentity(scenario, shard) ==
  IF scenario \in Coordinates /\ shard = Second
  THEN [Identity EXCEPT ![scenario] = "different"]
  ELSE Identity

Admission(shard) ==
  IF Policy = "read-local-git" THEN
    IF LocalGitReads(state.scenario, shard) THEN Inventory \ {"total"} ELSE Inventory
  ELSE IF HasReading(state.scenario, shard) THEN state.admitted
  ELSE Inventory

Part(admitted, shard) ==
  {Files[i] : i \in {j \in DOMAIN Files : Files[j] \in admitted
               /\ Cardinality({k \in 1..j : Files[k] \in admitted}) % 2 = shard % 2}}

Take(shard) ==
  IF /\ HasReading(state.scenario, shard) \/ Policy = "run-without-reading"
     /\ LocalIdentity(state.scenario, shard) = state.identity \/ Policy = "accept-foreign-reading"
    THEN [result |-> "runs", files |-> Part(Admission(shard), shard)]
    ELSE [result |-> "refused", files |-> {}]

Consume ==
  /\ state.phase = "planned"
  /\ \E shard \in {First, Second}:
       /\ state.shards[shard].result = "pending"
       /\ state' = [state EXCEPT !.shards[shard] = Take(shard)]

Next == Plan \/ Consume

BothRead == state.phase = "planned" /\ \A i \in {First, Second}: state.shards[i].result # "pending"

RefusesWithoutReading ==
  state.phase = "planned" =>
    \A i \in {First, Second}: ~HasReading(state.scenario, i) => state.shards[i].result # "runs"

RefusesForeignReading ==
  state.phase = "planned" =>
    \A i \in {First, Second}: LocalIdentity(state.scenario, i) # state.identity => state.shards[i].result # "runs"

OnePlacement ==
  (BothRead /\ (\A i \in {First, Second}: state.shards[i].result = "runs")) =>
    LET first == state.shards[First].files
        second == state.shards[Second].files
    IN first \cup second = state.admitted /\ first \cap second = {}

Export ==
  IF ~BothRead THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    scenario |-> state.scenario,
    plannerReads |-> state.scenario # "planner-misses-ref",
    secondReads |-> LocalGitReads(state.scenario, Second),
    secondHasReading |-> HasReading(state.scenario, Second),
    differentCoordinate |-> IF state.scenario \in Coordinates THEN state.scenario ELSE "",
    admitted |-> state.admitted,
    first |-> state.shards[First].files,
    second |-> state.shards[Second].files
  ]))
===========================================================
