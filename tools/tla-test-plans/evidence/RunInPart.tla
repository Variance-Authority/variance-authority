----------------------------- MODULE RunInPart -----------------------------
EXTENDS Sequences, Naturals, TLC, Json

CONSTANT Policy
VARIABLE state

\* One test file holds two cases. The record holds a whole run of it, a checkout
\* runs the file again, whole or in part, and somebody asks what the last run
\* stopped entering.
Cases == {"discounts", "refunds"}
WholeFile == [discounts |-> {"applyDiscount", "round"}, refunds |-> {"refund"}]
OneCase == [discounts |-> {"applyDiscount"}]

\* What a run hands over: the cases it ran and what each entered, whether it
\* finished the file, and whether it said which cases it ran.
Runs ==
  [whole   |-> [ran |-> WholeFile, finished |-> TRUE, named |-> TRUE],
   part    |-> [ran |-> OneCase, finished |-> FALSE, named |-> TRUE],
   shorter |-> [ran |-> OneCase, finished |-> TRUE, named |-> TRUE],
   unnamed |-> [ran |-> OneCase, finished |-> FALSE, named |-> FALSE]]
Entered(run, c) == IF c \in DOMAIN Runs[run].ran THEN Runs[run].ran[c] ELSE {}

Init == state = [phase |-> "running", history |-> <<>>, rows |-> WholeFile,
                 before |-> [c \in Cases |-> {}], compared |-> {}]

\* ---- The decision on trial: which cases a run answers for, and what it lands
\* for each.
Answers(run) == IF ~Runs[run].named THEN {}
                ELSE IF Runs[run].finished THEN Cases ELSE DOMAIN Runs[run].ran
Compares(run) ==
  CASE Policy = "compare-whole-file" -> Cases
    [] Policy = "compare-finished-files" -> IF Runs[run].finished THEN Cases ELSE {}
    [] OTHER -> Answers(run)

Lands(run, c) ==
  IF Policy = "keep-what-it-stopped-entering" /\ ~Runs[run].finished
  THEN state.rows[c] \cup Entered(run, c) ELSE Entered(run, c)

Run(run) ==
  /\ state.phase = "running" /\ Len(state.history) < 3
  /\ state' = [state EXCEPT !.history = Append(@, run), !.before = state.rows,
       !.rows = [c \in Cases |-> IF c \in Answers(run) THEN Lands(run, c) ELSE @[c]],
       !.compared = Compares(run)]

Ask == /\ state.phase = "running" /\ state.history # <<>>
       /\ state' = [state EXCEPT !.phase = "asked"]
Publish == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "answered"]
Next == (\E run \in DOMAIN Runs : Run(run)) \/ Ask \/ Publish

\* ---- What happened, told from the history and the runs alone. A run shows a
\* case it named, and by finishing the file shows that a case it did not run is
\* gone. Of a case left out it shows nothing, so the run before it still stands.
published == state.phase = "answered"
pending == state.phase = "asked"
Shows(run, c) == Runs[run].named /\ (c \in DOMAIN Runs[run].ran \/ Runs[run].finished)
RECURSIVE Stands(_, _)
Stands(c, n) ==
  IF n = 0 THEN WholeFile[c]
  ELSE IF Shows(state.history[n], c) THEN Entered(state.history[n], c)
  ELSE Stands(c, n - 1)

N == Len(state.history)
Question(c) == <<c, state.history, "stopped entering">>
Finding(c, outcome) == [subject |-> c, scope |-> state.history, question |-> "stopped entering", outcome |-> outcome]
requested == IF pending \/ published THEN {Question(c) : c \in Cases} ELSE {}
readings ==
  IF ~published THEN {}
  ELSE {Finding(c, Stands(c, N - 1) \ Entered(state.history[N], c)) :
          c \in {d \in Cases : Shows(state.history[N], d)}}

\* ---- What the record answers.
StoppedEntering(c) == state.before[c] \ Entered(state.history[N], c)
claims == IF ~published THEN {} ELSE {Finding(c, StoppedEntering(c)) : c \in state.compared}
gaps == IF ~published THEN {} ELSE {Question(c) : c \in Cases \ state.compared}

\* The histories the tests replay.
Journeys == {<<"part">>, <<"shorter">>, <<"unnamed">>}
Export == (published /\ state.history \in Journeys) => PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [history |-> state.history, run |-> Runs[state.history[1]],
   stoppedEntering |-> [c \in state.compared |-> StoppedEntering(c)],
   notCompared |-> Cases \ state.compared]))

Apex == INSTANCE EvidenceClaims
Grounded == Apex!Grounded
Accounted == Apex!Accounted
RefinesEvidence == Apex!Spec
=============================================================================
