-------------------- MODULE SharedPass --------------------
EXTENDS Naturals, Sequences, FiniteSets, TLC, Json

CONSTANT Policy
VARIABLE state

\* A pull request's unit files run twice. The recorded run keeps module state
\* between the tests of a file. The shared pass resets it before every test.
\* Each run is the only witness of one defect, so a merge needs both.
\* "last-step-of-suite" is the pass as a last step of each recorded shard.
Files == 1..4
UnitCounts == 1..4
Most == 2
Defects == {"none", "needs-leftover", "broken-by-leftover"}
Fates == {"runs", "skipped", "cancelled"}

Init ==
  \E units \in UnitCounts, defect \in Defects, fate \in Fates:
    state = [units |-> units, defect |-> defect, fate |-> fate,
             suite |-> "pending", observed |-> "nothing",
             shared |-> "pending", sharedFiles |-> {},
             record |-> "pending", check |-> "pending"]

PassJobs == IF state.units < Most THEN state.units ELSE Most
Total == IF Policy = "borrowed-count" THEN state.units ELSE PassJobs
PassShards == {<<part, Total>> : part \in 1..PassJobs}
Part(shard) == {file \in Files : file % shard[2] = shard[1] % shard[2]}

RunSuite ==
  /\ state.suite = "pending"
  /\ LET observed == IF Policy = "one-reset-run" THEN "reset" ELSE "kept"
         red == IF observed = "reset" THEN state.defect = "needs-leftover"
                ELSE state.defect = "broken-by-leftover"
     IN state' = [state EXCEPT !.suite = IF red THEN "failure" ELSE "success",
                               !.observed = observed]

RunShared ==
  /\ state.shared = "pending"
  /\ LET ran == IF state.fate = "runs" THEN UNION {Part(shard) : shard \in PassShards} ELSE {}
     IN state' = [state EXCEPT
          !.sharedFiles = ran,
          !.shared = IF state.fate # "runs" THEN state.fate
                     ELSE IF state.defect = "needs-leftover" THEN "failure" ELSE "success"]

MayRecord ==
  /\ state.suite # "pending"
  /\ Policy = "last-step-of-suite" => state.shared # "pending"

Record ==
  /\ state.record = "pending"
  /\ MayRecord
  /\ state' = [state EXCEPT !.record = "success"]

Passes(result) ==
  result = "success" \/ (Policy = "skipped-is-green" /\ result = "skipped")

Check ==
  /\ state.check = "pending"
  /\ "pending" \notin {state.suite, state.shared, state.record}
  /\ state' = [state EXCEPT !.check =
       IF /\ Passes(state.suite)
          /\ Passes(state.record)
          /\ Passes(state.shared) \/ Policy = "ungated"
       THEN "success" ELSE "failure"]

Next == RunSuite \/ RunShared \/ Record \/ Check

\* What a merge needs, said without the jobs or the gate.
Mergeable == state.defect = "none" /\ state.fate = "runs"

GateIsRight == state.check # "pending" => (state.check = "success") = Mergeable

EveryFileShared ==
  (state.shared # "pending" /\ state.fate = "runs") => state.sharedFiles = Files

RecordKeepsState == state.record = "success" => state.observed = "kept"

\* The record alone: the gate does wait for the pass, since a red pass stops the merge.
RecordNeverWaits ==
  (state.suite # "pending" /\ state.record = "pending") => ENABLED Record

Export ==
  IF state.check = "pending" THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    units |-> state.units,
    defect |-> state.defect,
    fate |-> state.fate,
    passShards |-> PassShards,
    results |-> [suite |-> state.suite, shared |-> state.shared, record |-> state.record],
    mergeable |-> Mergeable
  ]))
===========================================================
