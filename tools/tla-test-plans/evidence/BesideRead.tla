---------------------------- MODULE BesideRead -----------------------------
\* Promises: ../record.md
\* Part: reading the record. `variance covering` asks a checkout's own record of a suite of a
\*   file its own run never loaded. The record was laid on nothing, so it may hold only the
\*   test files that ran here, and the mainline's record may be on the machine beside it.
\* Question: which test files of the suite here enter or load the file, and which record says so?
\* If wrong: a change skips a test that the mainline's record shows enters the file, or is
\*   told of a test the suite here no longer runs.
\* Leaves out: a file the own run did load, whose other tests need a read per test (#3200);
\*   which mainline record is read, `mainlineBase`'s choice, even one newer than HEAD; and how
\*   an edited text is framed.
\* Held by: `besideOf` in `packages/cli/src/commands/suite-base.ts` and `besideIndex`
\*   in `packages/cli/src/commands/covering-beside.ts`, through `covering-beside.tla.test.ts`
\*   beside them. The records are written by the test; no runner runs.
EXTENDS Sequences, FiniteSets, TLC, Json

\* `contract` is the right one. The wrong ones:
\*   `refuse`: a file the own record lacks is refused, whatever else the machine holds.
\*   `no-ledger-is-part`: a record with no ledger is taken to hold part of the suite,
\*     whether or not its run said so.
\*   `credit-held-loaders`: the tests that load the file are read from the whole mainline
\*     record, those the cut left out among them.
\*   `drop-crossed-modules`: a file the left-out tests alone entered is cut with them, so
\*     the tests that only load it go too.
\*   `cut-partly-run`: a test file that ran here only in part is cut as one that ran whole.
\*   `keep-deleted`: a test file this checkout no longer has is answered for.
CONSTANT Policy
VARIABLE state

\* `ran` ran here whole, laid on no base, and did not load the file. `partly` ran here only
\* in part, a case of it left out or failed, and what it did run did not load the file:
\* nobody here looked at the rest of it. `unrun` is on disk and did not run here: it is in
\* the suite exactly when that run was a part of it, since a whole run runs every test the
\* suite holds. `deleted` is gone from this checkout. The mainline's record, if the machine
\* holds it, has a row of the file for each of them.
Tests == {"ran", "partly", "unrun", "deleted"}
Rows == {"enters", "loads", "none"}
Here == {"ran", "partly"} \cup (IF state.first = "part" THEN {"unrun"} ELSE {})

\* The first run was whole or a part, and wrote so in the record, or said nothing. The
\* mainline's record may come to the machine before the question is answered.
Init == \E first \in {"whole", "part"}, said \in {"whole", "part", "unsaid"}, mainline \in [Tests -> Rows] :
  /\ said \in {first, "unsaid"}
  /\ state = [phase |-> "running", first |-> first, said |-> said, mainline |-> mainline, held |-> FALSE]
Arrive == /\ state.phase \in {"running", "asked"} /\ ~state.held
          /\ state' = [state EXCEPT !.held = TRUE]
Ask == /\ state.phase = "running"
       /\ state' = [state EXCEPT !.phase = "asked"]
Publish == /\ state.phase = "asked"
           /\ state' = [state EXCEPT !.phase = "answered"]
Next == Arrive \/ Ask \/ Publish

published == state.phase = "answered"
pending == state.phase = "asked"
Question(t) == <<t, "the file", "enters or loads">>
Finding(t, row, from) == [subject |-> t, scope |-> "the file", question |-> "enters or loads", outcome |-> [row |-> row, from |-> from]]
requested == IF pending \/ published THEN {Question(t) : t \in Here} ELSE {}

\* ---- What is so. The run here shows that `ran` does not load the file. The mainline's
\* rows of `partly` and `unrun` speak for this checkout when the record says its run was a
\* part, so that a test it did not run is still in the suite; nothing else says that.
\* Keeps: ../promises/a-run-speaks-only-for-what-it-reached.md
readings == IF ~published THEN {}
            ELSE {Finding("ran", "none", "here")}
                 \cup (IF state.held /\ state.said = "part" THEN {Finding(t, state.mainline[t], "mainline") : t \in {"partly", "unrun"}} ELSE {})

\* ---- The decision on trial: whether the mainline is read beside the own record, and what
\* of it is kept.
Beside == state.held /\ (state.said = "part" \/ Policy = "no-ledger-is-part") /\ Policy # "refuse"
Kept == {"unrun"} \cup (IF Policy = "cut-partly-run" THEN {} ELSE {"partly"})
        \cup (IF Policy = "keep-deleted" THEN {"deleted"} ELSE {})
\* What the cut says of a test: the row of one it keeps, and the loaders as the policy reads them.
Credited(t) ==
  IF Policy = "credit-held-loaders" /\ state.mainline[t] = "loads" THEN "loads"
  ELSE IF t \in Kept THEN state.mainline[t] ELSE "none"
\* The file stays in the cut while a kept test enters it, or while nothing entered it at all.
Holds == IF Policy = "drop-crossed-modules"
         THEN (\E t \in Kept : state.mainline[t] = "enters") \/ (\A t \in Tests : state.mainline[t] # "enters")
         ELSE TRUE
Answered == Beside /\ Holds
\* The tests an answer read from the mainline names, as it names them.
Named == IF ~Answered THEN [t \in {} |-> "none"]
         ELSE [t \in {u \in Tests : Credited(u) # "none"} |-> Credited(t)]
From(t) == IF t = "ran" /\ "ran" \notin DOMAIN Named THEN "here" ELSE "mainline"
Outcome(t) == IF t \in DOMAIN Named THEN Named[t] ELSE "none"

\* A refusal says the run here never loaded the file, and has no answer for any other test.
\* An answer read beside it speaks for `ran` from the own record, and for each test it
\* keeps from the mainline's.
\* Keeps: ../promises/every-row-names-its-run.md
\* Keeps: ../promises/answer-what-can-be-answered.md
claims == IF ~published THEN {}
          ELSE {Finding("ran", Outcome("ran"), From("ran"))}
               \cup (IF Answered THEN {Finding(t, Outcome(t), "mainline") : t \in (Kept \cup DOMAIN Named) \ {"ran"}} ELSE {})
\* Keeps: ../promises/nobody-looked-is-said.md
gaps == IF ~published \/ Answered THEN {} ELSE {Question(t) : t \in Here \ {"ran"}}

\* The worlds the tests replay: the first run, what it said, and the mainline's rows.
World(first, said, enters, loads) ==
  [first |-> first, said |-> said, mainline |-> [t \in Tests |-> IF t \in enters THEN "enters" ELSE IF t \in loads THEN "loads" ELSE "none"]]
Journeys ==
  "a run in part, and the mainline's test enters the file" :> World("part", "part", {"unrun", "deleted"}, {})
  @@ "a run in part, and the mainline's test only loads the file the run here entered there" :> World("part", "part", {"ran"}, {"unrun", "deleted"})
  @@ "a run in part, and no test the mainline answers for enters or loads the file" :> World("part", "part", {"ran", "deleted"}, {})
  @@ "a whole run, and a test the suite here no longer holds enters the file" :> World("whole", "whole", {"unrun", "deleted"}, {})
  @@ "a run in part, and the mainline's test that ran here only in part enters the file" :> World("part", "part", {"partly"}, {})
  @@ "a run in part that did not say so" :> World("part", "unsaid", {"unrun"}, {})
Export == published /\ state.held => \A scenario \in DOMAIN Journeys :
  Journeys[scenario] = [first |-> state.first, said |-> state.said, mainline |-> state.mainline] =>
    PrintT("VARIANCE_TEST_PLAN " \o ToJson(
      [question |-> [scenario |-> scenario] @@ Journeys[scenario],
       answers |-> [refused |-> ~Answered, tests |-> [t \in Tests |-> Outcome(t)]]]))
=============================================================================
