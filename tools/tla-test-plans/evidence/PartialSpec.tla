---------------------------- MODULE PartialSpec ----------------------------
EXTENDS Naturals, Sequences, TLC, Json

CONSTANTS Policy, Runs
VARIABLE state

\* One spec file is run a few times and recorded after each. Its case "adds"
\* always finishes, in a worker of its own. "removes" meets one fate per run.
\* One project runs the file: which others the configuration has is not a silence
\* about a case, and `left-out.test.ts` holds what a run without them records.
Cases == {"adds", "removes"}
Fates == {"ran", "skipped by its text", "deleted", "left out by a filter",
          "skipped by a failed sibling", "never started", "interrupted",
          "failed before its fixtures", "lost with its worker"}

\* What happened: whether the run showed every case the file declares, whether it
\* showed all that "removes" enters, and whether the file's text still runs it.
\* A case that passed in a worker that then died showed nothing.
World(fate) ==
  CASE fate = "ran"                 -> [whole |-> TRUE,  finished |-> TRUE,  runs |-> TRUE]
    [] fate = "skipped by its text" -> [whole |-> TRUE,  finished |-> FALSE, runs |-> FALSE]
    [] fate = "deleted"             -> [whole |-> TRUE,  finished |-> FALSE, runs |-> FALSE]
    [] OTHER                        -> [whole |-> FALSE, finished |-> FALSE, runs |-> TRUE]

\* What Playwright let the recorder see of "removes": whether the loaded file
\* declares it, whether the run began with it, how the reporter saw it end and
\* was told to expect, and what its worker's fixture marked.
Seen(fate) ==
  CASE fate = "ran" ->
         [declared |-> TRUE, planned |-> TRUE, result |-> "passed", expected |-> "passed", marked |-> "finished"]
    [] fate = "skipped by its text" ->
         [declared |-> TRUE, planned |-> TRUE, result |-> "skipped", expected |-> "skipped", marked |-> "nothing"]
    [] fate = "deleted" ->
         [declared |-> FALSE, planned |-> FALSE, result |-> "none", expected |-> "none", marked |-> "nothing"]
    [] fate = "left out by a filter" ->
         [declared |-> TRUE, planned |-> FALSE, result |-> "none", expected |-> "none", marked |-> "nothing"]
    [] fate = "skipped by a failed sibling" ->
         [declared |-> TRUE, planned |-> TRUE, result |-> "skipped", expected |-> "passed", marked |-> "nothing"]
    [] fate = "never started" ->
         [declared |-> TRUE, planned |-> TRUE, result |-> "none", expected |-> "passed", marked |-> "nothing"]
    [] fate = "interrupted" ->
         [declared |-> TRUE, planned |-> TRUE, result |-> "interrupted", expected |-> "passed", marked |-> "stopped"]
    [] fate = "failed before its fixtures" ->
         [declared |-> TRUE, planned |-> TRUE, result |-> "failed", expected |-> "passed", marked |-> "nothing"]
    [] fate = "lost with its worker" ->
         [declared |-> TRUE, planned |-> TRUE, result |-> "passed", expected |-> "passed", marked |-> "nothing"]

Init == state = [history |-> <<>>, fate |-> "none", phase |-> "new",
                 record |-> [whole |-> FALSE, rows |-> [case \in Cases |-> 0]]]

Ask == /\ state.phase \in {"new", "answered"}
       /\ Len(state.history) < Runs
       /\ \E fate \in Fates : state' = [state EXCEPT !.fate = fate, !.phase = "asked"]

Run == /\ state.phase = "asked"
       /\ state' = [state EXCEPT !.phase = "ran", !.history = Append(@, state.fate)]

\* Whether the adapter tells the record that the run saw all of the file. A case
\* its worker marked stopped always spoils it; the policy judges the silences.
Whole(seen) ==
  LET skipped == seen.result = "skipped" /\ seen.expected = "skipped"
      reached == skipped \/ (seen.result = "passed" /\ seen.marked = "finished")
  IN /\ seen.marked # "stopped"
     /\ CASE Policy = "silence is whole" -> TRUE
          [] Policy = "a filter is the only gap" -> seen.declared => seen.planned
          [] Policy = "the plan is the file" -> seen.planned => reached
          [] Policy = "any result is reached" -> seen.declared => seen.result # "none"
          [] Policy = "a pass is evidence" -> seen.declared => (skipped \/ seen.result = "passed")
          [] Policy = "a skip is a miss" -> seen.declared => seen.result = "passed"
          [] Policy = "the last record is the file" -> state.record.rows["removes"] # 0 => reached
          [] OTHER -> seen.declared => reached

\* The landing every runner shares: a whole file's rows replace the ones before
\* them, and a partial file's rows replace those of the cases that finished.
Land(whole, finished) ==
  [whole |-> whole,
   rows |-> [case \in Cases |-> IF case \in finished THEN Len(state.history)
                                ELSE IF whole THEN 0 ELSE state.record.rows[case]]]

Answer == /\ state.phase = "ran"
          /\ LET seen == Seen(state.fate)
                 finished == {"adds"} \cup (IF seen.marked = "finished" THEN {"removes"} ELSE {})
             IN state' = [state EXCEPT !.phase = "answered", !.record = Land(Whole(seen), finished)]

Next == Ask \/ Run \/ Answer

Question(name) == <<"tests/cart.spec.ts", "the file as last run", name>>
Finding(name, outcome) ==
  [subject |-> "tests/cart.spec.ts", scope |-> "the file as last run", question |-> name, outcome |-> ToString(outcome)]

requested == IF state.phase = "new" THEN {}
             ELSE {Question("reached whole"), Question("adds")} \cup
               (IF World(state.fate).runs THEN {Question("removes")} ELSE {})
pending == state.phase \in {"asked", "ran"}
published == state.phase = "answered"

\* The run that last showed what "removes" enters. A text that stopped running
\* the case ended what the runs before it showed.
Shown == {run \in 1..Len(state.history) :
            /\ World(state.history[run]).finished
            /\ \A later \in (run + 1)..Len(state.history) :
                 World(state.history[later]).runs /\ ~World(state.history[later]).finished}

readings == IF state.history = <<>> THEN {}
            ELSE {Finding("reached whole", World(state.history[Len(state.history)]).whole),
                  Finding("adds", Len(state.history))}
                 \cup {Finding("removes", run) : run \in Shown}

claims == IF ~published THEN {}
          ELSE {Finding("reached whole", state.record.whole)}
               \cup {Finding(case, state.record.rows[case]) : case \in {one \in Cases : state.record.rows[one] # 0}}

gaps == IF ~published THEN {}
        ELSE requested \ ({Question("reached whole")}
                          \cup {Question(case) : case \in {one \in Cases : state.record.rows[one] # 0}})

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
Accounted == Apex!Accounted
RefinesEvidence == Apex!Spec

Export == IF ~published THEN TRUE ELSE PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [runs |-> [run \in 1..Len(state.history) |->
               [fate |-> state.history[run], removes |-> Seen(state.history[run])]],
   expected |-> state.record]))
===========================================================================
