-------------------- MODULE BudgetAdmission --------------------
\* Promises: ../selection.md
\* Part: the local loop. `VARIANCE_AUTHORITY_BUDGET` limits how many tests one run takes
\*   beside the ones the change edits, by the time each took when it was last recorded. It is
\*   not a deadline: a test may take longer than its record says. It comes after selection has ranked the tests
\*   that concern a change, and before the runner starts; CI runs what is left.
\* Question: which test files run now, and which are left for CI by name? The budget
\*   bounds what runs beside the change, never the change's own tests: an edited test runs
\*   whatever its price, its recorded time is spent first, and a file the change did not
\*   touch runs only if the budget took it.
\* If wrong: a developer edits a test and it does not run, the loop takes in more than
\*   the budget pays for, or tests are dropped and nobody is told.
\* Leaves out: how the tests were selected and ranked (SelectionHandover), runs that ask
\*   for a distance, and what CI does with the rest.
\* Held by: `withinBudget` in `packages/cli/src/commands/select-budget.ts`, through
\*   `select-budget-contract.tla.test.ts` beside it.
EXTENDS Integers, FiniteSets, Sequences, TLC, Json

\* `edits-outside` is the right one. `cut-unnamed` plans the same run, but does not say
\* which files it left out. The other wrong ones are explained in `Admitted`.
CONSTANT Policy
VARIABLE state

Budget == 2
\* "near" and "far" are tests the change reaches, "edited" is a test the change edits,
\* and "stranger" is a test on disk that the record knows nothing about.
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

\* The queue is taken in order until a file does not fit.
Prefix(ceiling) ==
  IF Cost("near") > ceiling THEN {}
  ELSE IF Cost("near") + Cost("far") > ceiling THEN {"near"}
  ELSE {"near", "far"}

\* The files the plan sends to the runner.
Admitted(edit, collection) ==
  CASE Policy \in {"edits-outside", "cut-unnamed"} -> Edited(edit) \cup Prefix(Left(edit))
    \* #2839: an edit joins the queue only when the record or collection names it, and must fit.
    [] Policy = "edits-priced" ->
         (IF edit = "none" \/ (edit = "new" /\ ~collection) THEN Prefix(Budget)
          ELSE IF Budget < Price(edit) THEN {}
          ELSE Edited(edit) \cup Prefix(Budget - Price(edit)))
    \* Edits free of charge: the queue beside them overspends the budget.
    [] Policy = "edits-free" -> Edited(edit) \cup Prefix(Budget)
    \* Whatever the record does not know counts as new.
    [] Policy = "unknown-is-new" -> Edited(edit) \cup {"stranger"} \cup Prefix(Left(edit))

\* The files the budget prices and takes in order.
\* #2839 priced an edit beside the others, and never mentioned one it could not price.
Ranked(edit, collection) == {"near", "far"} \cup
  (IF Policy = "edits-priced" /\ (edit # "new" \/ collection) THEN Edited(edit) ELSE {})
\* What the plan names as left for CI: every ranked file that did not fit.
Named(edit, collection, runs) ==
  IF Policy = "cut-unnamed" THEN {} ELSE Ranked(edit, collection) \ runs

Init == state = [phase |-> "start"]

\* The developer runs the loop after an edit. `collection` is whether the runner's own list
\* of files reached the planner.
Ask ==
  /\ state.phase = "start"
  /\ \E edit \in Edits, collection \in BOOLEAN:
       state' = [phase |-> "asked", edit |-> edit, collection |-> collection,
                 runs |-> {}, left |-> {}]

Plan ==
  /\ state.phase = "asked"
  /\ LET runs == Admitted(state.edit, state.collection) \cap Collected(state.edit)
     IN state' = [state EXCEPT !.phase = "planned", !.runs = runs,
          !.left = Named(state.edit, state.collection, runs)]

Next == Ask \/ Plan

\* Of every file the runner collects: does this change, named by its edit, concern the file?
Question(file) == <<file, state.edit, "concerned">>
Finding(file) ==
  [subject |-> file, scope |-> state.edit, question |-> "concerned", outcome |-> "yes"]
pending == state.phase = "asked"
published == state.phase = "planned"
\* The world, stated apart from the operators the plan admits by.
Touched == IF state.edit = "none" THEN {} ELSE {"edited"}
OnDisk == IF state.edit = "none" THEN Files \ {"edited"} ELSE Files
requested == IF state.phase = "start" THEN {} ELSE {Question(file) : file \in OnDisk}
\* The change edited one test, and the record reaches two others. Nothing speaks of the stranger.
readings == IF state.phase = "start" THEN {}
            ELSE {Finding(file) : file \in Touched \cup {"near", "far"}}
\* To run a file or to leave it for CI by name is to say that the change concerns it. What the
\* plan does neither with is a gap, which the runner tells as a count: it selected 2 of 4 files.
Spoken == state.runs \cup state.left
\* Keeps: ../promises/every-run-has-a-reason.md
claims == IF published THEN {Finding(file) : file \in Spoken} ELSE {}
\* Keeps: ../promises/nothing-lost-silently.md
\* Keeps: ../promises/the-budget-bounds-the-rest.md
gaps == IF published THEN {Question(file) : file \in OnDisk \ Spoken} ELSE {}

\* An edit left for CI by name is accounted for, and the change still owes its own test a run here.
\* Keeps: ../promises/the-budget-bounds-the-rest.md
EditsRun == published => Touched \subseteq state.runs
\* Running a file and leaving it say the same of the change, so the contract cannot tell them apart.
\* Keeps: ../promises/the-budget-bounds-the-rest.md
RunOrLeft == published => state.runs \cap state.left = {}

\* A price bounds what is run beside the edit. No reading shows it, so the contract cannot say it.
\* Both laws add up the prices as the scenario states them, apart from the plan's arithmetic.
Own == CASE state.edit = "fast" -> 1 [] state.edit = "slow" -> 3 [] OTHER -> 0
Beside == state.runs \cap {"near", "far"}
Spent(files) == (IF "near" \in files THEN 1 ELSE 0) + (IF "far" \in files THEN 2 ELSE 0)
\* Keeps: ../promises/the-budget-bounds-the-rest.md
WithinBudget == published => Beside = {} \/ Own + Spent(Beside) <= Budget
\* A file is left only when it, and everything nearer than it, would not have fitted.
UpTo(file) == IF file = "near" THEN {"near"} ELSE {"near", "far"}
\* Keeps: ../promises/the-budget-bounds-the-rest.md
FillsBudget == published =>
  \A file \in {"near", "far"} \ state.runs : Own + Spent(UpTo(file)) > Budget

Export ==
  IF ~published THEN TRUE
  ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson([
    question |-> [edit |-> state.edit, collection |-> state.collection],
    answers |-> [runs |-> [file \in Files |-> file \in state.runs],
                 left |-> [file \in Files |-> file \in state.left]]
  ]))
==================================================================
