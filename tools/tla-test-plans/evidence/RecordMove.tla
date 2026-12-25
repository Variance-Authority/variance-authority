---------------------------- MODULE RecordMove -----------------------------
\* Promises: ../record.md
\* Part: the local loop, when a checkout moves onto a newer mainline (a pull or a rebase) and
\*   its record of what each test ran moves with it. It comes between a run here and the next
\*   selection; TopUp asks the same of CI.
\* Question: a test file was run here, whole or in part, over a mainline that has since moved.
\*   Is each of its cases now read from the run here or from mainline's, and as of when?
\* If wrong: a case is judged by a run that no longer describes it. The change it covers skips
\*   it, or work done here is thrown away and tests run again for nothing.
\* Leaves out: which tests the record then selects (SelectionHandover), what one partial run
\*   says of a function (RunInPart), and parts from several machines (ShardFold).
\* Held by: `suiteBase` in `packages/cli/src/commands/suite-base.ts` and `markCarriedOwnStates`
\*   in `packages/sense/src/test-selection/own-layer.ts`, through `record-move.tla.test.ts`
\*   beside the first. Only some of the histories checked here are replayed.
EXTENDS Sequences, Naturals, FiniteSets, TLC, Json

\* `contract` is the right one. A run "counts" when it was made over the mainline moved to, or
\* when a rebase carried it. The wrong ones:
\*   `own-whole-file`: one run that counts keeps the whole file, with the cases it never ran.
\*   `own-finished-files`: a run in part keeps nothing, not even the case it ran.
\*   `own-cases-that-ran`: a case that a finished run showed is gone comes back from mainline.
\*   `keep-what-it-stopped-entering`: a run in part adds to what a case entered, and never
\*     takes away what the case no longer enters.
\*   `count-refused-runs`: a run over an older mainline counts too.
\*   `count-only-the-last-vouched-run`: a rebase carries the last run and drops those before it.
\*   `count-the-mainlines-runs`: after a rebase, mainline's own run is taken for the checkout's.
\*   `date-by-the-old-mainline`: the row is mainline's new one, and the date is of the old one.
\*   `date-by-refused-runs`: the row is mainline's, and the date is of a run that is not used.
CONSTANT Policy
VARIABLE state

\* One test file holds two cases. A checkout reads the mainline's whole run of
\* it, runs the file again, whole or in part, and may move onto a newer
\* mainline. Then somebody asks which run each case is read from and when that
\* was, and skips tests on the answer.
Cases == {"discounts", "refunds"}
WholeFile == [discounts |-> {"applyDiscount", "round"}, refunds |-> {"refund"}]
OneCase == [discounts |-> {"applyDiscount"}]

\* What a run hands over: the cases it ran and what each entered, whether it
\* finished the file, and whether it said which cases it ran.
Runs ==
  [whole   |-> [ran |-> WholeFile, finished |-> TRUE, named |-> TRUE],
   part    |-> [ran |-> OneCase, finished |-> FALSE, named |-> TRUE],
   rest    |-> [ran |-> [refunds |-> {"refund"}], finished |-> FALSE, named |-> TRUE],
   shorter |-> [ran |-> OneCase, finished |-> TRUE, named |-> TRUE],
   unnamed |-> [ran |-> OneCase, finished |-> FALSE, named |-> FALSE]]
Entered(run, c) == IF c \in DOMAIN Runs[run].ran THEN Runs[run].ran[c] ELSE {}
Mainline(k) == <<"M1", "M2", "M3">>[k]

\* A step is a run at a commit of the checkout's own made over one of the
\* mainline's, a move onto the next mainline, or a rebase after which the
\* ledger vouches for the commits the file was run at.
Steps == [did : DOMAIN Runs, over : 1..3]
IsRun(step) == step.did \in DOMAIN Runs
Count(steps, is(_)) == Len(SelectSeq(steps, is))
Label(n) == "run " \o ToString(n)

\* What the record holds: a row for each case, and beside the rows the run that
\* finished the file, the later ones that ran it in part with the cases each
\* names, and the ledger's last run of it with whether it vouches for the file.
Nobody == [by |-> "nobody", over |-> 0]
MainlineAt(k) == [by |-> Mainline(k), over |-> 0]
Init == state = [phase |-> "running", history |-> <<>>, base |-> 1,
                 rows |-> [c \in Cases |-> [by |-> "M1", regions |-> WholeFile[c]]],
                 place |-> MainlineAt(1), parts |-> <<>>, last |-> Nobody, vouched |-> FALSE]

\* ---- The decision on trial: which cases a run answers for and what it lands
\* for each, and what a move leaves of the checkout's runs.
Answers(run) == IF ~Runs[run].named THEN {}
                ELSE IF Runs[run].finished THEN Cases ELSE DOMAIN Runs[run].ran
Lands(run, c) ==
  IF Policy = "keep-what-it-stopped-entering" /\ ~Runs[run].finished
  THEN state.rows[c].regions \cup Entered(run, c) ELSE Entered(run, c)

Naming(c) == {i \in DOMAIN state.parts : c \in state.parts[i].names}
Latest(those) == CHOOSE i \in those : \A j \in those : j <= i
Dated(c) == IF Naming(c) = {} THEN state.place.by ELSE state.parts[Latest(Naming(c))].at.by

\* Whether a run made at `at` still answers once mainline is at `next`.
Counts(at, next) ==
  /\ at.over > 0 \/ (Policy = "count-the-mainlines-runs" /\ state.vouched)
  /\ \/ at.over >= next
     \/ Policy = "count-refused-runs"
     \/ state.vouched /\ (Policy = "count-only-the-last-vouched-run" => at = state.last)
Finished(next) == Counts(state.place, next)
Keeps(c, next) ==
  CASE Policy = "own-whole-file" -> Finished(next) \/ \E i \in DOMAIN state.parts : Counts(state.parts[i].at, next)
    [] Policy = "own-finished-files" -> Finished(next)
    [] Policy = "own-cases-that-ran" /\ state.rows[c].regions = {} -> FALSE
    [] OTHER -> Finished(next) \/ (Naming(c) # {} /\ Counts(state.parts[Latest(Naming(c))].at, next))
PartsLeft(next) ==
  IF Finished(next) \/ Policy = "date-by-refused-runs" THEN state.parts
  ELSE LET standing == SelectSeq(state.parts, LAMBDA part : Counts(part.at, next))
       IN [i \in DOMAIN standing |-> [standing[i] EXCEPT !.names = {c \in @ : Keeps(c, next)}]]

Run(step) ==
  LET run == step.did
      at == [by |-> Label(Count(state.history, IsRun) + 1), over |-> step.over]
      finished == Runs[run].finished
  IN state' = [state EXCEPT !.history = Append(@, step),
       !.rows = [c \in Cases |-> IF c \in Answers(run) THEN [by |-> at.by, regions |-> Lands(run, c)] ELSE @[c]],
       !.place = IF finished THEN at ELSE @,
       !.parts = IF finished THEN <<>> ELSE Append(@, [at |-> at, names |-> Answers(run)]),
       !.last = at, !.vouched = @ /\ ~finished]

\* The checkout moves onto the next mainline commit.
Move ==
  LET next == state.base + 1
      stays == Counts(state.last, next) \/ \E c \in Cases : Keeps(c, next)
  IN /\ next <= 3
     /\ state' = [state EXCEPT !.history = Append(@, [did |-> "move"]), !.base = next,
          !.rows = [c \in Cases |-> IF Keeps(c, next) THEN @[c] ELSE [by |-> Mainline(next), regions |-> WholeFile[c]]],
          !.place = IF Finished(next) \/ Policy = "date-by-the-old-mainline" THEN @ ELSE MainlineAt(next),
          !.parts = PartsLeft(next),
          !.last = IF stays THEN @ ELSE Nobody, !.vouched = @ /\ stays]

\* A rebase rewrote the checkout's commits, and the ledger vouches for the runs made at them.
Carry == /\ state.last # Nobody
         /\ state' = [state EXCEPT !.history = Append(@, [did |-> "carry"]), !.vouched = TRUE]

\* A move compares a run's commit only with the mainline it moves to, so a run
\* over a newer mainline than the last one moved to answers as one over that.
\* Such a history is not asked about, and none is walked that must end as one.
Longest == 4
Reachable(over) == over <= state.base + (Longest - Len(state.history) - 1)
Ask == /\ state.history # <<>>
       /\ \A n \in DOMAIN state.history : IsRun(state.history[n]) => state.history[n].over <= state.base
       /\ state' = [state EXCEPT !.phase = "asked"]
Publish == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "answered"]
Next == \/ /\ state.phase = "running" /\ Len(state.history) < Longest
           /\ (\E step \in Steps : step.over >= state.last.over /\ Reachable(step.over) /\ Run(step)) \/ Move \/ Carry
        \/ state.phase = "running" /\ Ask
        \/ Publish

\* ---- What happened, told from the history and the runs alone. A run shows a
\* case it named, and by finishing the file shows that a case it did not run is
\* gone. Of a case left out it shows nothing, so the run before it still stands.
published == state.phase = "answered"
pending == state.phase = "asked"
N == Len(state.history)
Did(n) == state.history[n].did
Ran(n) == IsRun(state.history[n])
Finishes(n) == Ran(n) /\ Runs[Did(n)].finished
Shows(n, c) == Ran(n) /\ Runs[Did(n)].named /\ (c \in DOMAIN Runs[Did(n)].ran \/ Runs[Did(n)].finished)
MainlineBy(n) == 1 + Cardinality({m \in 1..n : Did(m) = "move"})

\* A run stands through a move when its commit was made over the mainline moved
\* to, or a rebase carried the file since it was last finished. One move it
\* does not stand through ends it.
RECURSIVE StandsThrough(_, _)
CarriedAt(move) ==
  \E rebase \in 1..(move - 1) :
    /\ Did(rebase) = "carry"
    /\ \E n \in 1..(rebase - 1) : Ran(n) /\ StandsThrough(n, rebase)
    /\ \A n \in (rebase + 1)..(move - 1) : ~Finishes(n)
StandsThrough(n, upTo) ==
  \A move \in (n + 1)..upTo : Did(move) = "move" =>
    state.history[n].over >= MainlineBy(move) \/ CarriedAt(move)

\* The last run that showed the case showed it last. It answers while it
\* stands, or while the run that finished the file before it does; what an
\* earlier run showed it replaced, so otherwise the mainline answers.
Newest(those) == CHOOSE n \in those : \A m \in those : m <= n
Shown(c, upTo) ==
  LET showing == {n \in 1..upTo : Shows(n, c)}
      n == Newest(showing)
      finishing == {m \in 1..n : Finishes(m)}
  IN IF showing # {} /\ (StandsThrough(n, upTo) \/ (finishing # {} /\ StandsThrough(Newest(finishing), upTo)))
     THEN [by |-> Label(Cardinality({m \in 1..n : Ran(m)})), regions |-> Entered(Did(n), c)]
     ELSE [by |-> Mainline(MainlineBy(upTo)), regions |-> WholeFile[c]]

Finding(c, outcome) == [subject |-> c, scope |-> state.history, question |-> "read from", outcome |-> outcome]
requested == IF pending \/ published THEN {<<c, state.history, "read from">> : c \in Cases} ELSE {}
readings ==
  IF published THEN {Finding(c, Shown(c, N) @@ [dated |-> Shown(c, N).by]) : c \in Cases} ELSE {}

\* ---- What the record answers. The mainline ran every case, so none is a gap.
ReadFrom(c) == state.rows[c] @@ [dated |-> Dated(c)]
\* Keeps: ../promises/every-row-names-its-run.md
\* Keeps: ../promises/answer-what-can-be-answered.md
claims == IF published THEN {Finding(c, ReadFrom(c)) : c \in Cases} ELSE {}
\* Keeps: ../promises/answer-what-can-be-answered.md
gaps == {}

\* The histories the tests replay.
At(run, k) == [did |-> run, over |-> k]
Moved == [did |-> "move"]
Carried == [did |-> "carry"]
Journeys ==
  {<<Moved, At("part", 2)>>, <<At("part", 2), Moved>>, <<At("shorter", 2), Moved>>, <<At("unnamed", 2), Moved>>,
   <<At("part", 3), Moved, Moved>>, <<At("part", 2), Moved, At("rest", 3), Moved>>,
   <<At("shorter", 2), At("part", 2), Moved>>, <<At("shorter", 1), At("part", 2), Moved>>,
   <<At("shorter", 1), Carried, At("part", 2), Moved>>, <<At("whole", 1), Carried, At("part", 2), Moved>>}
Told(step) == IF IsRun(step) THEN step.did \o " over " \o Mainline(step.over) ELSE step.did
Export == (published /\ state.history \in Journeys) => PrintT("VARIANCE_TEST_PLAN " \o ToJson(
  [question |-> [history |-> [n \in 1..N |-> Told(state.history[n])],
                 steps |-> [n \in 1..N |-> IF Ran(n) THEN state.history[n] @@ Runs[Did(n)] ELSE state.history[n]]],
   \* A row that entered nothing is of a case a whole run showed is gone.
   answers |-> [readFrom |-> [c \in Cases |-> IF state.rows[c].regions = {} THEN "gone" ELSE ReadFrom(c)]]]))
=============================================================================
