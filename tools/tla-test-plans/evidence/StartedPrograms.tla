-------------------------- MODULE StartedPrograms --------------------------
EXTENDS Sequences, FiniteSets, Naturals, TLC, Json

CONSTANT Policy
VARIABLE state

\* A test starts Node programs, and none of what they load runs in the test's
\* own process. It is recorded once or twice, a `/// <depends>` may be added or
\* removed, and somebody changes a file. May the test be left out of the run?
\* The test's own process entered nothing the change touches: that row is
\* `SourceGraphSelection`'s to read.
\*
\* `cli` and `worker` are files of the repository. `inline` is a program with
\* no file to name, such as `node -e` or a package's own command.
Files == {"cli", "worker"}
Programs == Files \cup {"inline"}
Changes == Files \cup {"elsewhere"}
Nobody == {"nobody watched"}

\* A run in part leaves cases out, so what it did not start says nothing. A
\* recorder that does not watch leaves no word of what was started.
Runs == [whole: BOOLEAN, watched: BOOLEAN, started: SUBSET Programs]

\* ---- What the record keeps.
Seen(run) == IF run.watched THEN run.started ELSE Nobody
Joined(held, seen) == IF held = Nobody \/ seen = Nobody THEN Nobody ELSE held \cup seen
Unrecorded == [whole |-> FALSE, starts |-> {}, vouched |-> {}]
Landed(record, run, declared) ==
  [whole |-> record.whole \/ run.whole,
   starts |-> IF run.whole \/ Policy = "last-run-wins" THEN Seen(run) ELSE Joined(record.starts, Seen(run)),
   vouched |-> declared]

\* `then` is what the callers declared while the test was recorded, and `now`
\* what they declare on the tree the question is asked of.
Init == \E then \in SUBSET Files :
  state = [phase |-> "running", history |-> <<>>, record |-> Unrecorded, then |-> then, now |-> then, change |-> "elsewhere"]
Run(run) ==
  /\ state.phase = "running" /\ Len(state.history) < 2
  /\ state' = [state EXCEPT !.history = Append(@, run), !.record = Landed(@, run, state.then)]
Ask(now, change) ==
  /\ state.phase = "running" /\ state.history # <<>>
  /\ state' = [state EXCEPT !.phase = "asked", !.now = now, !.change = change]
Publish == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "answered"]
Next == (\E run \in Runs : Run(run)) \/ (\E now \in SUBSET Files, change \in Changes : Ask(now, change)) \/ Publish

published == state.phase = "answered"
pending == state.phase = "asked"

\* ---- What can be known, told from the history alone. The last whole run and
\* every run in part since say what the test starts.
N == Len(state.history)
Wholes == {n \in 1..N : state.history[n].whole}
Since == {n \in 1..N : \A whole \in Wholes : n >= whole}
Watched == Wholes # {} /\ \A n \in Since : state.history[n].watched
Started == UNION {state.history[n].started : n \in Since}

\* A file is read when a declaration names that file. A program with no file
\* has no name to check, so a declaration that speaks of no other program the
\* test started is its author's word for it.
Unread(started, declared) ==
  {p \in started : IF p = "inline" THEN declared \ started = {} ELSE p \notin declared}

Scope == <<state.history, state.now, state.change>>
Question == <<"the test", Scope, "reaches the change">>
Finding(outcome) == [subject |-> Question[1], scope |-> Scope, question |-> Question[3], outcome |-> outcome]
Truth == IF state.change \in state.now THEN "reached"
         ELSE IF Watched /\ Unread(Started, state.now) = {} THEN "not reached" ELSE "unknown"
requested == IF pending \/ published THEN {Question} ELSE {}
readings == IF published /\ Truth # "unknown" THEN {Finding(Truth)} ELSE {}

\* ---- The decision on trial: what a selection says, from the record and the
\* declarations of the tree.
Starts == IF state.record.starts = Nobody /\ Policy = "absent-is-empty" THEN {} ELSE state.record.starts
Unfollowed ==
  LET declared == IF Policy = "stored-discharge" THEN state.record.vouched \cup state.now ELSE state.now
  IN CASE Starts = Nobody -> {}
       [] Policy = "follow-nothing-say-nothing" -> {}
       [] Policy = "any-declaration" -> IF declared = {} THEN Starts ELSE {}
       [] Policy = "run-every-starter" -> Starts
       [] OTHER -> Unread(Starts, declared)
Decision ==
  CASE state.change \in state.now -> "reached"
    [] ~state.record.whole -> "unfinished"
    [] Starts = Nobody -> "unwatched"
    [] Unfollowed # {} -> "unfollowed"
    [] OTHER -> "not reached"
\* A test left out runs nothing, so every other answer admits it.
Admits == Decision # "not reached"
Named == IF Decision = "unfollowed" /\ Policy # "run-it-unnamed" THEN Unfollowed ELSE {}
Open == Decision \in {"unfinished", "unwatched"} \/ (Decision = "unfollowed" /\ Named # {})

claims == IF published /\ Decision \in {"reached", "not reached"} THEN {Finding(Decision)} ELSE {}
gaps == IF published /\ Open THEN {Question} ELSE {}

\* A program the test starts broke, and a full run fails.
NoMissedFailure == published /\ Wholes # {} /\ state.change \in Started => Admits

\* The selections the tests replay.
Whole(started) == [whole |-> TRUE, watched |-> TRUE, started |-> started]
Part(started) == [Whole(started) EXCEPT !.whole = FALSE]
Unwatched(started) == [Whole(started) EXCEPT !.watched = FALSE]
Journey(history, then, now, change) == [history |-> history, then |-> then, now |-> now, change |-> change]
Journeys ==
  "an undeclared program changed" :> Journey(<<Whole({"cli"})>>, {}, {}, "cli")
  @@ "an undeclared program, and a change elsewhere" :> Journey(<<Whole({"cli"})>>, {}, {}, "elsewhere")
  @@ "a declared program changed" :> Journey(<<Whole({"cli"})>>, {"cli"}, {"cli"}, "cli")
  @@ "a declared program, and a change elsewhere" :> Journey(<<Whole({"cli"})>>, {"cli"}, {"cli"}, "elsewhere")
  @@ "no Node program, and a change elsewhere" :> Journey(<<Whole({})>>, {}, {}, "elsewhere")
  @@ "one program of two declared, and the other changed" :> Journey(<<Whole(Files)>>, {"cli"}, {"cli"}, "worker")
  @@ "a run in part that started nothing" :> Journey(<<Whole({"cli"}), Part({})>>, {}, {}, "cli")
  @@ "a declaration removed after the recording" :> Journey(<<Whole({"cli"})>>, {"cli"}, {}, "cli")
  @@ "a program with no file, and a declaration for it" :> Journey(<<Whole({"inline"})>>, {"cli"}, {"cli"}, "elsewhere")
  @@ "a program with no file, and a declaration of another" :> Journey(<<Whole({"cli", "inline"})>>, {"cli"}, {"cli"}, "elsewhere")
  @@ "a recording nobody watched" :> Journey(<<Unwatched({"cli"})>>, {}, {}, "cli")
Export == published => \A scenario \in DOMAIN Journeys :
  Journeys[scenario] = Journey(state.history, state.then, state.now, state.change) => PrintT("VARIANCE_TEST_PLAN " \o ToJson(
    [question |-> [scenario |-> scenario, history |-> state.history, then |-> state.then, now |-> state.now, change |-> state.change],
     answers |-> [admits |-> Admits, decision |-> Decision, named |-> Named]]))
=============================================================================
