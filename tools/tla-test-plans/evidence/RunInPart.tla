----------------------------- MODULE RunInPart -----------------------------
\* Promises: ../record.md
\* Part: reading the record. `variance covering --against` and `variance review` compare two to
\*   say that a function lost tests. It comes after a test file was run again, often only one
\*   case of it, and before somebody acts on the loss.
\* Question: fewer cases are seen to enter this function than before. Did a case stop entering
\*   it, or has nobody looked since the function was edited?
\* If wrong: a developer is told that a test was lost when it was only left out of a run, or
\*   is not told of one that was.
\* Leaves out: which run a row is read from after mainline moves (RecordMove), and whether an
\*   entered function is also checked (TestGrowth).
\* Held by: `motionAgainst`, `motionOfLast` and `motionOfRuns` in
\*   `packages/cli/src/commands/covering-motion.ts`, through
\*   `covering-landing-motion.tla.test.ts` beside it. The records compared are
\*   written by the test; no runner runs.
EXTENDS Sequences, FiniteSets, Naturals, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `absent-is-stopped`: a case nobody has looked at since the edit is counted as lost.
\*   `base-callers-only`: an unknown case casts doubt only if the earlier record had it there.
\*   `place-by-commit`: an edit is noticed only if a commit lies between it and the last run.
\*   `leave-out-unnamed`: a function with no answer is left out, and nobody is told.
\*   `edited-is-unknown`: an edited function gets no answer, though a run has seen it since.
CONSTANT Policy
VARIABLE state

\* One test file holds two cases, and in a whole run each entered its own
\* function. Then, once or twice, somebody may edit a function, may commit,
\* and runs the file again, and a case may come to enter the other's function
\* too. They compare the last record with any record before it, which may itself
\* follow a run that left a case out, and ask of each function the earlier record
\* had a case in: do as many cases still enter it?
Cases == {"discounts", "refunds"}
Functions == {"applyDiscount", "refund"}
None == "none"

\* What a run can do: the cases it ran, the functions each of them entered, and
\* whether it finished the file, so a case it did not run is gone.
Nothing == [c \in Cases |-> {}]
Runs ==
  [whole       |-> [ran |-> Cases, entered |-> [discounts |-> {"applyDiscount"}, refunds |-> {"refund"}], finished |-> TRUE],
   part        |-> [ran |-> {"discounts"}, entered |-> [Nothing EXCEPT !["discounts"] = {"applyDiscount"}], finished |-> FALSE],
   partBoth    |-> [ran |-> {"discounts"}, entered |-> [Nothing EXCEPT !["discounts"] = Functions], finished |-> FALSE],
   partStopped |-> [ran |-> {"discounts"}, entered |-> Nothing, finished |-> FALSE],
   shorter     |-> [ran |-> {"discounts"}, entered |-> Nothing, finished |-> TRUE]]
Steps == [edited: Functions \cup {None}, committed: BOOLEAN, run: DOMAIN Runs]

\* What the record keeps after a run, of each case in each function. A case the
\* run left out keeps its row, unless the text of a function it entered changed:
\* there it is marked unknown.
Shows(run, c) == c \in Runs[run].ran \/ Runs[run].finished
Observed(run, c, f) == IF f \in Runs[run].entered[c] THEN "enters" ELSE "stopped"
Record(run) == [c \in Cases |-> [f \in Functions |-> Observed(run, c, f)]]
Landed(record, step) == [c \in Cases |-> [f \in Functions |->
  IF Shows(step.run, c) THEN Observed(step.run, c, f)
  ELSE IF step.edited = f /\ record[c][f] = "enters" THEN "unknown" ELSE record[c][f]]]

\* `records[1]` is the whole run's, and `records[n + 1]` the one step `n` left.
Init == state = [phase |-> "running", history |-> <<>>, records |-> <<Record("whole")>>, base |-> 0]
Run(step) ==
  /\ state.phase = "running" /\ Len(state.history) < 2
  /\ state' = [state EXCEPT !.history = Append(@, step), !.records = Append(@, Landed(@[Len(@)], step))]

Ask(base) == /\ state.phase = "running"
             /\ state' = [state EXCEPT !.phase = "asked", !.base = base]
Publish == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "answered"]
Next == (\E step \in Steps : Run(step)) \/ (\E base \in 0..(Len(state.history) - 1) : Ask(base)) \/ Publish

\* ---- What happened, told from the history alone, as it stood after step `at`.
\* The last run that showed a case answers for it. A function edited since may
\* have lost the case that entered it, and nobody has looked. A case last seen
\* not to enter stays so: the claim is that it stopped, and a run saw that.
N == Len(state.history)
Latest(c, at) == CHOOSE n \in 0..at :
  /\ n = 0 \/ Shows(state.history[n].run, c)
  /\ \A later \in (n + 1)..at : ~Shows(state.history[later].run, c)
EditedSince(c, f, at) == {n \in (Latest(c, at) + 1)..at : state.history[n].edited = f}
LastSeen(c, f, at) ==
  Observed(IF Latest(c, at) = 0 THEN "whole" ELSE state.history[Latest(c, at)].run, c, f)

Unseen(f, at) == {c \in Cases : LastSeen(c, f, at) = "enters" /\ EditedSince(c, f, at) # {}}
Seen(f, at) == {c \in Cases : LastSeen(c, f, at) = "enters"} \ Unseen(f, at)

\* What became of a function `was` cases entered and `are` enter now.
Motion(was, are) == IF Cardinality(are) >= Cardinality(was) THEN "kept" ELSE IF are = {} THEN "lost" ELSE "thinned"

published == state.phase = "answered"
pending == state.phase = "asked"
Asked == {f \in Functions : Seen(f, state.base) # {}}
Scope == <<state.base, state.history>>
Question(f) == <<f, Scope, "as many enter">>
Finding(f, outcome) == [subject |-> f, scope |-> Scope, question |-> "as many enter", outcome |-> outcome]
\* Fewer cases are seen to enter, and one nobody has looked at may still do.
Open(f) == Motion(Seen(f, state.base), Seen(f, N)) # "kept" /\ Unseen(f, N) # {}
requested == IF pending \/ published THEN {Question(f) : f \in Asked} ELSE {}
readings == IF ~published THEN {}
            ELSE {Finding(f, Motion(Seen(f, state.base), Seen(f, N))) : f \in {g \in Asked : ~Open(g)}}

\* ---- The decision on trial: what the comparison says of a function, from the
\* two records.
Now == state.records[Len(state.records)]
Rows(record, f, kind) == {c \in Cases : record[c][f] = kind}
Was(f) == Rows(state.records[state.base + 1], f, "enters")
CommitsBetween(c, n) == \E m \in (Latest(c, N) + 1)..n : state.history[m].committed
Doubted(f) ==
  LET unknown == Rows(Now, f, "unknown")
  IN CASE Policy = "absent-is-stopped" -> {}
       [] Policy = "base-callers-only" -> unknown \cap Was(f)
       [] Policy = "place-by-commit" -> {c \in unknown : \E n \in EditedSince(c, f, N) : CommitsBetween(c, n)}
       [] OTHER -> unknown
Answer(f) ==
  LET motion == Motion(Was(f), Rows(Now, f, "enters"))
  IN CASE Policy = "edited-is-unknown" /\ (\E n \in 1..N : state.history[n].edited = f) -> "unknown"
       [] motion # "kept" /\ Doubted(f) # {} -> IF Policy = "leave-out-unnamed" THEN "silent" ELSE "unknown"
       [] OTHER -> motion
\* Keeps: ../promises/a-run-speaks-only-for-what-it-reached.md
\* Keeps: ../promises/nobody-looked-is-said.md
claims == IF ~published THEN {} ELSE {Finding(f, Answer(f)) : f \in {g \in Asked : Answer(g) \notin {"unknown", "silent"}}}
\* Keeps: ../promises/nobody-looked-is-said.md
\* Keeps: ../promises/answer-what-can-be-answered.md
gaps == IF ~published THEN {} ELSE {Question(f) : f \in {g \in Asked : Answer(g) = "unknown"}}

\* The comparisons the tests replay.
Step(edited, committed, run) == [edited |-> edited, committed |-> committed, run |-> run]
Journeys ==
  "an edit nobody committed, and a run in part" :> <<0, <<Step(None, TRUE, "whole"), Step("refund", FALSE, "part")>>>>
  @@ "an edit to refund, and a run in part that stopped" :> <<0, <<Step("refund", TRUE, "partStopped")>>>>
  @@ "an edit to applyDiscount, and a run in part" :> <<0, <<Step("applyDiscount", TRUE, "part")>>>>
  @@ "an edit to refund, and a whole run of fewer cases" :> <<0, <<Step("refund", TRUE, "shorter")>>>>
  \* Both records leave `refunds` unknown, and the case the earlier one had in `refund` left it.
  @@ "two runs in part, with refund edited before the first" :> <<1, <<Step("refund", TRUE, "partBoth"), Step(None, TRUE, "part")>>>>
  \* The same, over text nobody edited: `refunds` is known to enter, so fewer do.
  @@ "two runs in part over one text" :> <<1, <<Step(None, TRUE, "partBoth"), Step(None, TRUE, "part")>>>>
Export == published => \A scenario \in DOMAIN Journeys :
  Journeys[scenario] = Scope => PrintT("VARIANCE_TEST_PLAN " \o ToJson(
    [question |-> [scenario |-> scenario, base |-> state.base, history |-> state.history],
     answers |-> [f \in Functions |-> IF f \in Asked THEN Answer(f) ELSE "not asked"]]))
=============================================================================
