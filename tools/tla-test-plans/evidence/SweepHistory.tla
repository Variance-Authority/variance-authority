--------------------------- MODULE SweepHistory ---------------------------
EXTENDS Naturals, Sequences, FiniteSets, TLC, Json

CONSTANT Policy
VARIABLES logged, examined

\* Two profiles or scoped jobs can append under the same logical run.
\* Entries are indexed by observation time, independently of append order.
\* Workflow 3 examined another subject before workflow 2 disagreed.
Runs == << [id |-> 1, scope |-> "examined", unstable |-> TRUE],
           [id |-> 3, scope |-> "other", unstable |-> FALSE],
           [id |-> 2, scope |-> "examined", unstable |-> TRUE],
           [id |-> 3, scope |-> "examined", unstable |-> FALSE],
           [id |-> 4, scope |-> "legacy", unstable |-> FALSE],
           [id |-> 5, scope |-> "failed", unstable |-> FALSE],
           [id |-> 6, scope |-> "ordinary", unstable |-> FALSE],
           [id |-> 7, scope |-> "unreported", unstable |-> FALSE],
           [id |-> 1, scope |-> "examined", unstable |-> FALSE] >>

Init == /\ logged = {}
        /\ examined = {}

Counts(i) == CASE Policy = "count-requests" -> Runs[i].scope # "ordinary"
               [] Policy = "trust-legacy" -> Runs[i].scope \in {"examined", "legacy"}
               [] Policy = "assume-clean" -> Runs[i].scope \in {"examined", "unreported"}
               [] OTHER -> Runs[i].scope = "examined"

RecordRun == \E i \in (1..Len(Runs)) \ logged :
  /\ logged' = logged \cup {i}
  /\ examined' = IF Counts(i) /\ ~(Policy = "first-scope-wins" /\
                         \E j \in logged : Runs[j].id = Runs[i].id)
                   THEN examined \cup {Runs[i].id} ELSE examined

OccurrenceTimes == {i \in logged : Runs[i].unstable}
Occurrences == {Runs[i].id : i \in OccurrenceTimes}
LatestDisagreements == {Runs[i].id : i \in {j \in OccurrenceTimes : \A k \in OccurrenceTimes : j >= k}}
Applicable == {i \in logged : Counts(i)}
LaterExaminations ==
  {Runs[i].id : i \in {j \in Applicable : \A k \in OccurrenceTimes : j > k}} \
  (IF Policy = "clean-reappend" THEN LatestDisagreements ELSE Occurrences)

Capped ==
  LET newest == {i \in Applicable : \A j \in Applicable : i >= j}
  IN IF Policy = "cap-rows" THEN newest
     ELSE {i \in Applicable : \E j \in newest : Runs[i].id = Runs[j].id}

\* Entry 9 is a clean re-examination of the same workflow that disagreed at entry 1.
CapKeepsDisagreement == {1, 9} \subseteq logged => 1 \in Capped
CleanRecency == LaterExaminations \cap Occurrences = {}

\* The scenario supplies the successful second readings independently of Counts.
GroundedExaminations == examined = {Runs[i].id : i \in {1, 3, 4, 9} \cap logged}
Export == IF logged = 1..Len(Runs) THEN PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [ runs |-> Runs, sweeps |-> Cardinality(examined),
    occurrences |-> Cardinality(Occurrences), sweepsSince |-> Cardinality(LaterExaminations),
    capDisagrees |-> \E i \in Capped : Runs[i].unstable ])) ELSE TRUE
=============================================================================
