------------------- MODULE QueueHandoff -------------------
\* Promises: ../split-runs.md
\* Part: the merge queue, where the planner hands the test files of a queued commit to
\*   shards. It comes after QueueReuse has said which files need no run, and before the
\*   shards run theirs (QueueCarry).
\* Question: do the shards, each on its own machine, take exactly the files the planner
\*   split between them?
\* If wrong: two machines work out different splits. A file falls between them, no shard runs
\*   it, every shard is green, and a failure lands on `main`.
\* Leaves out: why a file may be skipped (QueueReuse), whether a shard ran what it took
\*   (QueueCarry), and folding the results (ShardFold).
\* Held by: `shardsOutput` in `packages/cli/src/commands/shards-command.ts` and `selectSuite`
\*   in `select-command.ts`, through `select-tested-hand.tla.test.ts` beside them. The
\*   replay asks each shard what it would take, and runs no tests.
EXTENDS Naturals, FiniteSets, Sequences, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `read-local-git`: each shard works the split out again from its own checkout.
\*   `run-without-reading`: a shard that did not get the planner's answer splits every file.
\*   `accept-foreign-reading`: a shard uses an answer made for another commit or suite.
CONSTANT Policy
VARIABLE state

\* Two shards, one fixed runner inventory, one leg, equal estimated times.
\* "extra" is collected but absent from the record. Only "total" can be reused.
\* This plan starts at the files it is asked to place. QueueReuse checks how Git evidence earns
\* reuse, and QueueChain asks this plan about the files QueueReuse left.
Files == <<"other", "total", "extra">>
Inventory == {Files[i] : i \in DOMAIN Files}
Coordinates == {"head", "suite", "base", "tested"}
\* "ref" is the commit the pull request was tested at; "reading" is the planner's answer, as
\* handed to a shard.
Scenarios == {"healthy", "consumer-misses-ref", "planner-misses-ref", "consumer-misses-reading"}
             \cup Coordinates
First == 1
Second == 2
Shards == {First, Second}

\* Whether the planner's answer reached this shard.
HasReading(scenario, shard) ==
  scenario # "consumer-misses-reading" \/ shard = First

\* Whether this shard's own checkout has the tested commit.
LocalGitReads(scenario, shard) ==
  scenario # "consumer-misses-ref" \/ shard = First

\* The second shard may stand at another head, suite, base or tested commit than the planner.
SameCheckout(scenario, shard) ==
  scenario \notin Coordinates \/ shard = First

Init == state = [phase |-> "new"]

\* What the plan is asked to place, and what the planner places: the laws hold it to the first.
PlanFrom(scenario, asked, admitted) ==
  /\ state.phase = "new"
  /\ state' = [phase |-> "planned", scenario |-> scenario, asked |-> asked, admitted |-> admitted,
               shards |-> [i \in Shards |-> [result |-> "pending", files |-> {}]]]

Plan == \E scenario \in Scenarios:
  PlanFrom(scenario, IF scenario = "planner-misses-ref" THEN {"other", "total", "extra"} ELSE {"other", "extra"},
           Inventory \ (IF scenario = "planner-misses-ref" THEN {} ELSE {"total"}))

Admission(shard) ==
  IF Policy = "read-local-git" THEN
    IF LocalGitReads(state.scenario, shard) THEN Inventory \ {"total"} ELSE Inventory
  ELSE IF HasReading(state.scenario, shard) THEN state.admitted
  ELSE Inventory

\* A shard's share of a list of files: every second one.
Part(admitted, shard) ==
  {Files[i] : i \in {j \in DOMAIN Files : Files[j] \in admitted
               /\ Cardinality({k \in 1..j : Files[k] \in admitted}) % 2 = shard % 2}}

\* A shard runs its share, or refuses and turns red.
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

\* The shard each file the queued commit still needs run is assigned to. Files of equal time are
\* placed in turn, in path order. A shard can know all this only from the planner's reading.
Placement ==
  CASE state.asked = {"other", "total", "extra"} -> [other |-> First, total |-> Second, extra |-> First]
    [] state.asked = {"other", "extra"} -> [other |-> First, extra |-> Second]
    [] state.asked = {"other", "total"} -> [other |-> First, total |-> Second]
    [] state.asked = {"other"} -> [other |-> First]
    [] state.asked = {"extra"} -> [extra |-> First]
    [] state.asked = {} -> [file \in {} |-> First]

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
\* Keeps: ../promises/every-file-has-one-place.md
claims == IF ~published THEN {}
          ELSE UNION {{Assigned(file, i) : file \in state.shards[i].files} : i \in Shards}
\* Keeps: ../promises/every-file-has-one-place.md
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
