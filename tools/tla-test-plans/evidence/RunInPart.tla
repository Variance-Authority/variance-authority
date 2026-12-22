----------------------------- MODULE RunInPart -----------------------------
EXTENDS Sequences, Naturals, TLC, Json

CONSTANT Policy
VARIABLE state

\* One test file holds two cases, and each entered one function in a whole run.
\* Then, one to three times, somebody may edit a function, may commit, and runs
\* the file again. They ask of each case: does it still enter its function?
Cases == {"discounts", "refunds"}
Function == [discounts |-> "applyDiscount", refunds |-> "refund"]
None == "none"

\* What a run can do: the cases it ran, those of them that entered their
\* function, and whether it finished the file, so a case it did not run is gone.
Runs ==
  [whole       |-> [ran |-> Cases, entered |-> Cases, finished |-> TRUE],
   part        |-> [ran |-> {"discounts"}, entered |-> {"discounts"}, finished |-> FALSE],
   partStopped |-> [ran |-> {"discounts"}, entered |-> {}, finished |-> FALSE],
   shorter     |-> [ran |-> {"discounts"}, entered |-> {}, finished |-> TRUE]]
Steps == [edited: {Function[c] : c \in Cases} \cup {None}, committed: BOOLEAN, run: DOMAIN Runs]

Init == state = [phase |-> "running", history |-> <<>>, row |-> [c \in Cases |-> "enters"]]

\* What the record keeps for a case after a run. A case the run left out keeps
\* its row, unless its function's text changed: then the row is marked unknown.
Shows(run, c) == c \in Runs[run].ran \/ Runs[run].finished
Observed(run, c) == IF c \in Runs[run].entered THEN "enters" ELSE "stopped"
Run(step) ==
  /\ state.phase = "running" /\ Len(state.history) < 3
  /\ state' = [state EXCEPT !.history = Append(@, step),
       !.row = [c \in Cases |->
         IF Shows(step.run, c) THEN Observed(step.run, c)
         ELSE IF step.edited = Function[c] /\ @[c] = "enters" THEN "unknown" ELSE @[c]]]

Ask == /\ state.phase = "running" /\ state.history # <<>>
       /\ state' = [state EXCEPT !.phase = "asked"]
Publish == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "answered"]
Next == (\E step \in Steps : Run(step)) \/ Ask \/ Publish

\* ---- What happened, told from the history alone. The last run that showed a
\* case answers for it. A function edited since may have lost the case that
\* entered it, and nobody has looked. A case last seen not to enter stays so:
\* the claim is that it stopped, and a run saw that.
N == Len(state.history)
Latest(c) == CHOOSE n \in 0..N :
  /\ n = 0 \/ Shows(state.history[n].run, c)
  /\ \A later \in (n + 1)..N : ~Shows(state.history[later].run, c)
EditedSince(c) == {n \in (Latest(c) + 1)..N : state.history[n].edited = Function[c]}
LastSeen(c) == IF Latest(c) = 0 THEN "enters" ELSE Observed(state.history[Latest(c)].run, c)

Unseen(c) == LastSeen(c) = "enters" /\ EditedSince(c) # {}

published == state.phase = "answered"
pending == state.phase = "asked"
Question(c) == <<c, state.history, "still enters">>
Finding(c, outcome) == [subject |-> c, scope |-> state.history, question |-> "still enters", outcome |-> outcome]
requested == IF pending \/ published THEN {Question(c) : c \in Cases} ELSE {}
readings == IF ~published THEN {}
            ELSE {Finding(c, LastSeen(c)) : c \in {d \in Cases : ~Unseen(d)}}

\* ---- The decision on trial: what the comparison says of a case.
CommitsBetween(c, n) == \E m \in (Latest(c) + 1)..n : state.history[m].committed
Answer(c) ==
  CASE Policy = "absent-is-stopped" /\ state.row[c] = "unknown" -> "stopped"
    [] Policy = "place-by-commit" /\ state.row[c] = "unknown" ->
         IF \E n \in EditedSince(c) : CommitsBetween(c, n) THEN "unknown" ELSE "stopped"
    [] Policy = "leave-out-unnamed" /\ state.row[c] = "unknown" -> "silent"
    [] Policy = "edited-is-unknown" /\ (\E n \in 1..N : state.history[n].edited = Function[c]) -> "unknown"
    [] OTHER -> state.row[c]
claims == IF ~published THEN {} ELSE {Finding(c, Answer(c)) : c \in {d \in Cases : Answer(d) \in {"enters", "stopped"}}}
gaps == IF ~published THEN {} ELSE {Question(c) : c \in {d \in Cases : Answer(d) = "unknown"}}

\* The histories the tests replay.
Step(edited, committed, run) == [edited |-> edited, committed |-> committed, run |-> run]
Journeys == {
  <<Step(None, TRUE, "whole"), Step("refund", FALSE, "part")>>,
  <<Step("refund", TRUE, "partStopped")>>,
  <<Step("applyDiscount", TRUE, "part")>>,
  <<Step("refund", TRUE, "shorter")>>}
Export == (published /\ state.history \in Journeys) => PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [history |-> state.history, answer |-> [c \in Cases |-> Answer(c)]]))
=============================================================================
