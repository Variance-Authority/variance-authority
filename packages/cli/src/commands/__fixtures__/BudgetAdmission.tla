-------------------- MODULE BudgetAdmission --------------------
\* What a finite budget admits to the runner (`select-budget.ts`). The budget
\* bounds the verification run beside the change, never the change's own
\* tests: an edited test runs whatever its price, its recorded time is spent
\* first, and a file the change did not touch runs only if the budget took it.
EXTENDS Integers, FiniteSets, Sequences, TLC, Json

CONSTANT Policy
VARIABLE state

Budget == 2
Files == {"edited", "near", "far", "stranger"}
\* "new": absent from the record. "fast" and "slow": recorded at 1 and 3.
Edits == {"none", "new", "fast", "slow"}
Recorded(edit) == CASE edit = "fast" -> 1 [] edit = "slow" -> 3 [] OTHER -> 0
Edited(edit) == IF edit = "none" THEN {} ELSE {"edited"}
\* The runner discovers every file on disk; the record never saw "stranger".
Collected(edit) == {"near", "far", "stranger"} \cup Edited(edit)
\* The ranked queue beside the edits, nearest first.
Cost(file) == IF file = "near" THEN 1 ELSE 2
\* #2839 priced an unrecorded edit at the slowest test of its package, here above the budget.
Price(edit) == IF edit = "new" THEN Budget + 1 ELSE Recorded(edit)
Left(edit) == IF Budget > Recorded(edit) THEN Budget - Recorded(edit) ELSE 0

Prefix(ceiling) ==
  IF Cost("near") > ceiling THEN {}
  ELSE IF Cost("near") + Cost("far") > ceiling THEN {"near"}
  ELSE {"near", "far"}

Admitted(edit, collection) ==
  CASE Policy = "edits-outside" -> Edited(edit) \cup Prefix(Left(edit))
    \* #2839: an edit joins the queue only when the record or collection names it, and must fit.
    [] Policy = "edits-priced" ->
         (IF edit = "none" \/ (edit = "new" /\ ~collection) THEN Prefix(Budget)
          ELSE IF Budget < Price(edit) THEN {}
          ELSE Edited(edit) \cup Prefix(Budget - Price(edit)))
    \* Edits free of charge: the queue beside them overspends the budget.
    [] Policy = "edits-free" -> Edited(edit) \cup Prefix(Budget)
    \* Whatever the record does not know counts as new.
    [] Policy = "unknown-is-new" -> Edited(edit) \cup {"stranger"} \cup Prefix(Left(edit))

Init == state = [phase |-> "start"]

Plan ==
  /\ state.phase = "start"
  /\ \E edit \in Edits, collection \in BOOLEAN:
       LET runs == Admitted(edit, collection) \cap Collected(edit)
       IN state' = [phase |-> "planned", edit |-> edit, collection |-> collection, runs |-> runs]

EditsRun == state.phase = "planned" => Edited(state.edit) \subseteq state.runs

NoStranger == state.phase = "planned" => "stranger" \notin state.runs

Beside(runs) == runs \ {"edited", "stranger"}
Spent(runs) == IF "near" \in runs THEN (IF "far" \in runs THEN 3 ELSE 1) ELSE (IF "far" \in runs THEN 2 ELSE 0)

WithinBudget == state.phase = "planned" => Spent(Beside(state.runs)) <= Left(state.edit)

FillsBudget == state.phase = "planned" => Beside(state.runs) = Prefix(Left(state.edit))

Export ==
  IF state.phase = "start" THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    edit |-> state.edit,
    collection |-> state.collection,
    runs |-> [file \in Files |-> file \in state.runs]
  ]))
==================================================================
