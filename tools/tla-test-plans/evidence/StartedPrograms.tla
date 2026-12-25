-------------------------- MODULE StartedPrograms --------------------------
\* Promises: ../selection.md
\* Part: choosing tests in `variance select`, for a test that starts other Node programs, such
\*   as a command line tool or a worker. It adds to SelectionHandover, which reads what the
\*   test's own process ran.
\* Question: what makes a test run when a program it starts loads files that are not in its
\*   record, and what is said when selection cannot read the program?
\* If wrong: a tool breaks, the only test that runs it is left out, and nothing says so; or
\*   every test that starts a program runs on every change.
\* Leaves out: what the test's own process entered (SelectionHandover), and a program that
\*   one of the started programs starts in turn.
\* Held by: `selectOutput` in `packages/cli/src/commands/select-command.ts`, through
\*   `started-programs.tla.integration.test.ts` beside it, recorded with Vitest. A runner that
\*   cannot watch what a test starts is in the model only.
EXTENDS Sequences, FiniteSets, Naturals, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `follow-nothing-say-nothing`: started programs are ignored, and the answer is silent on it.
\*   `run-what-cannot-be-read`: a test whose program cannot be read runs on every change.
\*   `a-readable-start-is-whole`: a program is taken to be read because its own file
\*     is, though a file it loads cannot be read, and nothing names it.
\*   `leave-out-unnamed`: that test is left out, and the program is not named.
\*   `a-word-for-a-closed-program`: a declaration of some other file is taken to cover a
\*     program whose imports cannot be read.
\*   `absent-is-empty`: a record that did not watch is read as a test that starts nothing.
\*   `cannot-is-empty`: a runner that cannot watch is read the same way.
\*   `the-tree-after-only`: what loaded a file is asked of the tree the change left, where
\*     nothing loads a file that is gone.
\*   `a-part-is-whole`: a run of some cases is taken to show all that the test starts.
CONSTANT Policy
VARIABLE state

\* A test starts Node programs, and none of what they load runs in the test's
\* own process. It is recorded once or twice, a `/// <depends>` may be added or
\* removed, and somebody changes a file. Does the change give a reason to run the
\* test? Not knowing what a program loads is the same for every change, so it is
\* no reason: the test is left out and the program is named.
\* The test's own process entered nothing the change touches: that row is
\* `SelectionHandover`'s to read.
\*
\* `cli` and `worker` are source files, whose imports selection reads, all the way
\* down. `loader` is a source file too, and a module it imports loads others by a
\* name built at run time: what selection reads of it is still a reason to run,
\* and is not all of it. Selection reads none of `tool`, a repository file nothing parses, or of `inline`, a program
\* with no file, such as `node -e` or a package's own command. A change to `tool`
\* itself is still a change to what the test started.
\* A file can be edited, or be gone: deleted, or renamed with nothing that loads it
\* updated. What loaded it before the change loads it no more, and is broken by that.
\* What a second run adds to the record does not depend on it, so a file is gone after one.
Files == {"cli", "worker"}
Closed == {"tool", "inline"}
Partly == {"loader"}
Programs == Files \cup Closed \cup Partly
Changes == Files \cup Partly \cup {"tool", "elsewhere"}
Removable == Files \cup {"tool"}
Nobody == {"nobody watched"}
Cannot == {"cannot be watched"}

\* A run in part leaves cases out, so what it did not start says nothing, and
\* the record stays unfinished until a whole run. A recorder that does not watch
\* leaves no word of what was started, and running the test again finds out. A
\* runner that has no way to watch says so, and running it again finds nothing.
Runs == [whole: BOOLEAN, watch: {"watched", "not watched", "cannot be watched"},
         started: {some \in SUBSET Programs : Cardinality(some) <= 2}]

\* ---- What the record keeps.
Seen(run) == CASE run.watch = "watched" -> run.started
               [] run.watch = "not watched" -> Nobody
               [] OTHER -> Cannot
Unrecorded == [whole |-> FALSE, starts |-> {}]
Joined(held, seen) == CASE Nobody \in {held, seen} -> Nobody
                        [] Cannot \in {held, seen} -> Cannot
                        [] OTHER -> held \cup seen
Landed(run) ==
  [whole |-> run.whole \/ Policy = "a-part-is-whole",
   starts |-> IF run.whole \/ Policy = "a-part-is-whole" THEN Seen(run) ELSE Joined(state.record.starts, Seen(run))]

\* `then` is what the callers declared while the test was recorded, and `now`
\* what they declare on the tree the question is asked of. `cli` and `worker`
\* are alike, so what was declared then is one of them or none.
\* The record holds no declaration, and joins two runs of one program each as it holds one
\* run of both. So a second run is asked of only where nothing was declared then and
\* neither run started more than one.
Init == \E then \in SUBSET {"cli"} :
  state = [phase |-> "running", history |-> <<>>, record |-> Unrecorded, then |-> then, now |-> then, change |-> "elsewhere", gone |-> FALSE]
Single(run) == Cardinality(run.started) <= 1
Run(run) ==
  /\ state.phase = "running" /\ Len(state.history) < 2
  /\ state.history # <<>> => state.then = {} /\ Single(state.history[1]) /\ Single(run)
  /\ state' = [state EXCEPT !.history = Append(@, run), !.record = Landed(run)]
Ask(now, change, gone) ==
  /\ state.phase = "running" /\ state.history # <<>>
  /\ gone => change \in Removable /\ Len(state.history) = 1
  /\ state' = [state EXCEPT !.phase = "asked", !.now = now, !.change = change, !.gone = gone]
Publish == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "answered"]
Next == (\E run \in Runs : Run(run)) \/ (\E now \in SUBSET Files, change \in Changes, gone \in BOOLEAN : Ask(now, change, gone)) \/ Publish

published == state.phase = "answered"
pending == state.phase = "asked"

\* ---- What can be known, told from the history alone. Only a whole run says
\* what the test does not start.
Last == state.history[Len(state.history)]
Watched == Last.whole /\ Last.watch = "watched"
\* What it does start: the last whole run and every run in part since.
Since == {n \in 1..Len(state.history) : \A later \in (n + 1)..Len(state.history) : ~state.history[later].whole}
Started == UNION {state.history[n].started : n \in Since}
\* What was seen of it. The record keeps one word for all of these runs, so one that
\* nobody could watch leaves the whole list unknown.
SeenStarted == IF \A n \in Since : state.history[n].watch = "watched" THEN Started ELSE {}

\* Nothing reads a closed program, or all of a `loader`: a declaration of another
\* file does not say that the file is all the program loads. A program whose module is
\* gone imports a name that leads nowhere now, so it is not read whole either.
Broken == IF state.gone THEN {state.change} ELSE {}
Unread(started) == started \cap (Closed \cup Partly \cup Broken)

Scope == <<state.history, state.now, state.change, state.gone>>
Question == <<"the test", Scope, "reaches the change">>
Finding(outcome) == [subject |-> Question[1], scope |-> Scope, question |-> Question[3], outcome |-> outcome]
Connected == state.change \in state.now \cup SeenStarted
Truth == IF Connected THEN "reached"
         ELSE IF Watched /\ Unread(Last.started) = {} THEN "not reached" ELSE "unknown"
requested == IF pending \/ published THEN {Question} ELSE {}
readings == IF published /\ Truth # "unknown" THEN {Finding(Truth)} ELSE {}

\* ---- The decision on trial: what a selection says, from the record and the
\* declarations of the tree.
Starts == CASE state.record.starts = Nobody /\ Policy = "absent-is-empty" -> {}
            [] state.record.starts = Cannot /\ Policy = "cannot-is-empty" -> {}
            [] OTHER -> state.record.starts
Known == IF Starts \in {Nobody, Cannot} THEN {} ELSE Starts
Followed == IF Policy = "follow-nothing-say-nothing" THEN {} ELSE Known
Unfollowed ==
  CASE Policy = "follow-nothing-say-nothing" -> {}
    [] Policy = "a-word-for-a-closed-program" /\ state.now \ Known # {} -> {}
    [] Policy = "a-readable-start-is-whole" -> Known \cap Closed
    [] OTHER -> Unread(Known)
Loaded == state.change \in state.now \cup Followed /\ ~(state.gone /\ Policy = "the-tree-after-only")
Decision ==
  CASE Loaded -> "reached"
    [] ~state.record.whole -> "unfinished"
    [] Starts = Nobody -> "unwatched"
    [] Starts = Cannot -> "unwatchable"
    [] Unfollowed # {} -> "unfollowed"
    [] OTHER -> "not reached"
\* A run answers what is unfinished or unwatched, once. No run answers what cannot
\* be watched or read, so those tests are left out and the answer says so.
Admits == Decision \in {"reached", "unfinished", "unwatched"}
  \/ (Decision = "unfollowed" /\ Policy = "run-what-cannot-be-read")
\* The programs named are the test's, whatever else the change says of it.
Named == IF state.record.whole /\ Policy # "leave-out-unnamed" THEN Unfollowed ELSE {}
Open == Decision \in {"unfinished", "unwatched", "unwatchable"} \/ (Decision = "unfollowed" /\ Named # {})

\* Keeps: ../promises/skip-only-on-evidence.md
claims == IF published /\ Decision \in {"reached", "not reached"} THEN {Finding(Decision)} ELSE {}
\* Keeps: ../promises/nothing-lost-silently.md
\* Keeps: ../promises/every-run-has-a-reason.md
gaps == IF published /\ Open THEN {Question} ELSE {}

\* A program the test starts may have broken: it loads the change, or nothing can
\* tell. The test runs, or the answer says what it leaves out.
\* Keeps: ../promises/nothing-lost-silently.md
NoSilentMiss == published /\ (state.change \in Started \/ Unread(Started) # {}) =>
  Admits \/ Question \in gaps
\* A test runs because the change is connected to it, or because one run fills in
\* its record.
\* Keeps: ../promises/every-run-has-a-reason.md
RunsForAReason == published /\ Admits =>
  Connected \/ ~Last.whole \/ Last.watch = "not watched"
\* Keeps: ../promises/answer-what-can-be-answered.md
UnwatchableOnlyWhereItCannotBe == published /\ Decision = "unwatchable" =>
  Last.watch = "cannot be watched"

\* The selections the tests replay. No journey holds a run that cannot be
\* watched: the replay records with Vitest, which can.
Whole(started) == [whole |-> TRUE, watch |-> "watched", started |-> started]
Part(started) == [Whole(started) EXCEPT !.whole = FALSE]
Unwatched(started) == [Whole(started) EXCEPT !.watch = "not watched"]
Asked(history, then, now, change, gone) == [history |-> history, then |-> then, now |-> now, change |-> change, gone |-> gone]
Journey(history, then, now, change) == Asked(history, then, now, change, FALSE)
Removal(history, then, change) == Asked(history, then, then, change, TRUE)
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
  @@ "a program nothing parses, and no declaration" :> Journey(<<Whole({"tool"})>>, {}, {}, "elsewhere")
  @@ "a program nothing parses, and a declaration for it" :> Journey(<<Whole({"tool"})>>, {"cli"}, {"cli"}, "elsewhere")
  @@ "a program nothing parses changed" :> Journey(<<Whole({"tool"})>>, {"cli"}, {"cli"}, "tool")
  @@ "a program nothing parses, and its declared source changed" :> Journey(<<Whole({"tool"})>>, {"cli"}, {"cli"}, "cli")
  @@ "a program whose import loads by a built name, and that import changed" :> Journey(<<Whole({"loader"})>>, {}, {}, "loader")
  @@ "a program whose import loads by a built name, and what it loads changed" :> Journey(<<Whole({"loader"})>>, {}, {}, "elsewhere")
  @@ "a module an undeclared program loads is gone" :> Removal(<<Whole({"cli"})>>, {}, "cli")
  @@ "a module a declared source loads is gone" :> Removal(<<Whole({"tool"})>>, {"cli"}, "cli")
  @@ "a program nothing parses is gone" :> Removal(<<Whole({"tool"})>>, {}, "tool")
  @@ "a module another program loads is gone" :> Removal(<<Whole({"cli"})>>, {}, "worker")
  @@ "a recording nobody watched" :> Journey(<<Unwatched({"cli"})>>, {}, {}, "cli")
Export == published => \A scenario \in DOMAIN Journeys :
  Journeys[scenario] = Asked(state.history, state.then, state.now, state.change, state.gone) => PrintT("VARIANCE_TEST_PLAN " \o ToJson(
    [question |-> [scenario |-> scenario, history |-> state.history, then |-> state.then, now |-> state.now, change |-> state.change, gone |-> state.gone],
     answers |-> [admits |-> Admits, decision |-> Decision, named |-> Named]]))
=============================================================================
