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
Scenarios == {"healthy", "consumer-misses-ref", "planner-misses-ref", "consumer-misses-reading"}
             \cup Coordinates
First == 1
Second == 2
Shards == {First, Second}

HasReading(scenario, shard) ==
  scenario # "consumer-misses-reading" \/ shard = First

LocalGitReads(scenario, shard) ==
  scenario # "consumer-misses-ref" \/ shard = First

\* The second shard may stand at another head, suite, base or tested commit than the planner.
SameCheckout(scenario, shard) ==
  scenario \notin Coordinates \/ shard = First

Init == state = [phase |-> "new"]

Plan ==
  /\ state.phase = "new"
  /\ \E scenario \in Scenarios:
       LET skip == IF scenario = "planner-misses-ref" THEN {} ELSE {"total"}
       IN state' = [phase |-> "planned", scenario |-> scenario, admitted |-> Inventory \ skip,
                    shards |-> [i \in Shards |-> [result |-> "pending", files |-> {}]]]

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
     /\ SameCheckout(state.scenario, shard) \/ Policy = "accept-foreign-reading"
    THEN [result |-> "takes", files |-> Part(Admission(shard), shard)]
    ELSE [result |-> "refused", files |-> {}]

Consume ==
  /\ state.phase = "planned"
  /\ \E shard \in Shards:
       /\ state.shards[shard].result = "pending"
       /\ state' = [state EXCEPT !.shards[shard] = Take(shard)]

Next == Plan \/ Consume

\* The files the queued commit still needs run, and the shard each is assigned to. Files of equal
\* time are placed in turn, in path order. "total" is reused unless the planner misses the ref.
\* A shard can know all this only from the planner's reading.
Placement ==
  IF state.scenario = "planner-misses-ref"
    THEN [other |-> First, total |-> Second, extra |-> First]
    ELSE [other |-> First, extra |-> Second]

\* The shards that hold the planner's reading of the commit they stand on.
Supplied == IF state.scenario \in {"healthy", "consumer-misses-ref", "planner-misses-ref"}
              THEN Shards ELSE {First}

\* This plan ends at assignment. A shard that takes a file has yet to run it: the runner says
\* that it ran and how it ended, and ShardFold what the queue may land on. The handoff is over
\* when both shards have answered. One that refuses is red, and the files placed on it are gaps.
Question(file) == <<file, "queued commit", "which shard it is assigned to">>
Assigned(file, shard) == [subject |-> file, scope |-> "queued commit",
                          question |-> "which shard it is assigned to", outcome |-> shard]
published == state.phase = "planned" /\ \A i \in Shards: state.shards[i].result # "pending"
pending == state.phase = "planned" /\ ~published
requested == IF state.phase = "new" THEN {} ELSE {Question(file) : file \in DOMAIN Placement}
readings == IF state.phase = "new" THEN {}
            ELSE {Assigned(file, Placement[file]) : file \in {one \in DOMAIN Placement :
                    Placement[one] \in Supplied}}
claims == IF ~published THEN {}
          ELSE UNION {{Assigned(file, i) : file \in state.shards[i].files} : i \in Shards}
gaps == IF ~published THEN {}
        ELSE {Question(file) : file \in {one \in DOMAIN Placement :
                state.shards[Placement[one]].result = "refused"}}

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> [
      scenario |-> state.scenario,
      plannerReads |-> state.scenario # "planner-misses-ref",
      secondReads |-> LocalGitReads(state.scenario, Second),
      secondHasReading |-> HasReading(state.scenario, Second),
      differentCoordinate |-> IF state.scenario \in Coordinates THEN state.scenario ELSE ""],
    answers |-> [
      admitted |-> state.admitted,
      first |-> state.shards[First].files,
      second |-> state.shards[Second].files]
  ]))
===========================================================
